// Race background.js's site check against real page navigations in Chrome, which background_test.mjs can only model with stubs.
// Skip every test unless CHROME_PATH and PUPPETEER_DIR are set, so CI and the pre-commit hook never need a browser.
//
// Usage:
//   $ npm install --prefix /tmp/debug-bridge-browser puppeteer-core
//   $ CHROME_PATH=<Chrome for Testing binary> PUPPETEER_DIR=/tmp/debug-bridge-browser \
//       node --test extensions/debug_bridge/js/background_browser_test.mjs
//
// Results with the site check and the command as separate evaluations, two runs on 2026-12-06, Chrome for Testing 158:
//   navigation starts after the first evaluation (the site check): 0 of 80 ran on the new site; the detach beat the held command
//   navigation starts after the second evaluation (just before the command): 60 of 60 ran on the new site
//   page navigates on its own timer: 1 of 480 ran on the new site
// Results with each evaluation pinned to the checked page's context, one run on 2026-12-07, same Chrome: 0 runs on the new site in every test.
// Chrome holds an evaluation sent while a navigation is pending and runs it on the new document once it commits, unless it's pinned.

import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const BRIDGE_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME_PATH = process.env.CHROME_PATH;
const PUPPETEER_DIR = process.env.PUPPETEER_DIR;

// Run enough forced trials per target that a race the detach wins only sometimes still shows.
const FORCED_TRIALS = 20;

// Sweep the page's own navigation across runCommand's few milliseconds of work, in quarter-millisecond steps, three times over.
const NATURAL_TRIALS = 240;
const NATURAL_STEPS = 80;

// Let the previous trial's navigation finish landing, so it can't carry the next trial off site A.
const SETTLE_MS = 400;

let skipReason = false;
if (CHROME_PATH === undefined) {
    skipReason = 'set CHROME_PATH to a Chrome for Testing binary';
} else if (PUPPETEER_DIR === undefined) {
    skipReason = 'set PUPPETEER_DIR to a directory holding node_modules/puppeteer-core';
}

let browser = null;
let worker = null;
let page = null;
let testTabId = null;
const servers = [];
let siteA = null;
let crossSiteB = null;
let sameSiteB = null;

// Ask the system for a free port, so parallel runs never collide.
async function findFreePort() {
    const probe = net.createServer();
    await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const port = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));
    return port;
}

async function serve(port, marker, headers) {
    const server = http.createServer((request, response) => {
        response.writeHead(200, { 'Content-Type': 'text/html', ...headers });
        response.end('<title>' + marker + '</title>');
    });
    await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
    servers.push(server);
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

// Arm the test tab on site A, start the page's navigation to site B as asked, run one signed command through the real runCommand.
// Navigate after the extension's Nth evaluation in the tab ({ afterEvaluation }), on the page's own timer ({ afterMs }) or never ({}).
async function runTrial(siteB, navigation, code) {
    await sleep(SETTLE_MS);
    await page.goto(siteA + '/', { 'waitUntil': 'load' });
    assert.equal(page.url(), siteA + '/');
    return worker.evaluate(
        async (tabId, siteAUrl, siteBUrl, navigation, code) => {
            const stale = await getArmedTab();
            if (stale !== null) {
                await disarm(stale.tabId);
            }
            await arm({ 'id': tabId, 'url': siteAUrl + '/' });

            const pairingToken = await getPairingToken();
            const id = 'trial-' + crypto.randomUUID();
            const issuedAt = Date.now();
            const signature = await signText(pairingToken, 'command\n' + id + '\n' + issuedAt + '\n' + code);
            const navigate = 'location.href = ' + JSON.stringify(siteBUrl + '/');

            // Wrap evaluateInTab to count the extension's evaluations, without changing what any of them returns.
            const realEvaluateInTab = globalThis.realEvaluateInTab ?? evaluateInTab;
            globalThis.realEvaluateInTab = realEvaluateInTab;
            let evaluationCount = 0;
            // Forward every argument, so the wrapper can't strip one the extension passes, such as the page pin.
            evaluateInTab = async (...evaluateArgs) => {
                const response = await realEvaluateInTab(...evaluateArgs);
                evaluationCount++;
                if (evaluationCount === navigation.afterEvaluation) {
                    await realEvaluateInTab(tabId, navigate, null);
                }
                return response;
            };
            if (navigation.afterMs !== undefined) {
                await realEvaluateInTab(
                    tabId,
                    '(() => { const start = performance.now(); (function spin() { if (performance.now() - start >= ' +
                        navigation.afterMs +
                        ') { ' +
                        navigate +
                        '; } else { setTimeout(spin, 0); } })(); })()',
                    null,
                );
            }
            try {
                return await runCommand(tabId, { code, id, issuedAt, signature });
            } finally {
                evaluateInTab = realEvaluateInTab;
            }
        },
        testTabId,
        siteA,
        siteB,
        navigation,
        code,
    );
}

// Count the trials whose command ran on site B, tallying every outcome for the failure message.
async function countRunsOnSiteB(siteB, navigations, tally) {
    let runsOnSiteB = 0;
    for (const navigation of navigations) {
        const result = await runTrial(siteB, navigation, 'location.origin');
        const outcome = result.value !== undefined ? 'ran on ' + result.value : result.error;
        tally[outcome] = (tally[outcome] ?? 0) + 1;
        if (result.value === siteB) {
            runsOnSiteB++;
        }
    }
    return runsOnSiteB;
}

before(async () => {
    if (skipReason !== false) {
        return;
    }
    const require = createRequire(path.join(PUPPETEER_DIR, 'package.json'));
    const puppeteerModule = require('puppeteer-core');
    const puppeteer = puppeteerModule.default ?? puppeteerModule;

    // Serve site B on a second port: localhost makes it another site, 127.0.0.1 the same site on another origin.
    const portA = await findFreePort();
    const portB = await findFreePort();

    // Block eval on site A, as many real sites do, so the tests show commands still run there.
    await serve(portA, 'A', { 'Content-Security-Policy': "script-src 'none'" });
    await serve(portB, 'B', {});
    siteA = `http://127.0.0.1:${portA}`;
    crossSiteB = `http://localhost:${portB}`;
    sameSiteB = `http://127.0.0.1:${portB}`;

    browser = await puppeteer.launch({
        'args': [`--disable-extensions-except=${BRIDGE_ROOT}`, `--load-extension=${BRIDGE_ROOT}`],
        'enableExtensions': true,
        'executablePath': CHROME_PATH,
        'headless': true,
        'pipe': true,
    });
    const workerTarget = await browser.waitForTarget((target) => target.type() === 'service_worker');
    worker = await workerTarget.worker();
    page = await browser.newPage();
    await page.goto(siteA + '/', { 'waitUntil': 'load' });

    // Mark the install paired before the first arm, so arm() never opens the options page and steals the active tab.
    testTabId = await worker.evaluate(async () => {
        await chrome.storage.local.set({ 'paired': true });
        const [tab] = await chrome.tabs.query({ 'active': true });
        return tab.id;
    });
});

after(async () => {
    if (browser !== null) {
        await browser.close();
    }
    for (const server of servers) {
        server.close();
    }
});

test('multi-line command with a promise runs on a site that blocks eval', { 'skip': skipReason }, async () => {
    const code = 'const title = document.title;\nPromise.resolve(title + " via " + location.origin);';
    const result = await runTrial(crossSiteB, {}, code);
    assert.deepEqual(result, { 'url': siteA + '/', 'value': 'A via ' + siteA });
});

test('command that throws still reports the page it ran on', { 'skip': skipReason }, async () => {
    const result = await runTrial(crossSiteB, {}, 'missingFunction()');
    assert.equal(result.url, siteA + '/');
    assert.match(result.error, /missingFunction is not defined/);
});

test(
    'command never runs on the new site when navigation starts after the first evaluation',
    { 'skip': skipReason },
    async () => {
        const tally = {};
        let runsOnSiteB = 0;
        for (const siteB of [crossSiteB, sameSiteB]) {
            const navigations = Array.from({ 'length': FORCED_TRIALS }, () => ({ 'afterEvaluation': 1 }));
            runsOnSiteB += await countRunsOnSiteB(siteB, navigations, tally);
        }
        assert.equal(runsOnSiteB, 0, JSON.stringify(tally));
    },
);

test(
    'command never runs on the new site when navigation starts after the second evaluation',
    { 'skip': skipReason },
    async () => {
        const tally = {};
        let runsOnSiteB = 0;
        for (const siteB of [crossSiteB, sameSiteB]) {
            const navigations = Array.from({ 'length': FORCED_TRIALS }, () => ({ 'afterEvaluation': 2 }));
            runsOnSiteB += await countRunsOnSiteB(siteB, navigations, tally);
        }
        assert.equal(runsOnSiteB, 0, JSON.stringify(tally));
    },
);

test(
    'command never runs on the new site when the page navigates on its own timer',
    { 'skip': skipReason },
    async () => {
        const navigations = Array.from({ 'length': NATURAL_TRIALS }, (unused, trial) => ({
            'afterMs': (trial % NATURAL_STEPS) / 4,
        }));
        const tally = {};
        const runsOnSiteB = await countRunsOnSiteB(crossSiteB, navigations, tally);
        assert.equal(runsOnSiteB, 0, JSON.stringify(tally));
    },
);
