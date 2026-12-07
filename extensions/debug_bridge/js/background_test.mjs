// Test background.js against the real server.php, with Chrome's APIs stubbed and a squatter on a second port.
//
// Usage:
//   $ node --test extensions/debug_bridge/js/background_test.mjs

import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import vm from 'node:vm';

const BRIDGE_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BRIDGE_TOKEN = 'ab'.repeat(32);
const ARMED_ORIGIN = 'https://armed.test';
const ARMED_TAB_ID = 7;

const bridgeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'debug-bridge-test-'));
let serverProcess = null;
let serverUrl = null;
let squatter = null;
let squatterUrl = null;

// Ask the system for a free port, so parallel runs never collide.
async function findFreePort() {
    const probe = net.createServer();
    await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const port = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));
    return port;
}

// Wait until the server accepts connections, since php -S binds a moment after it spawns.
async function waitForPort(port) {
    for (let attempt = 0; attempt < 50; attempt++) {
        const isOpen = await new Promise((resolve) => {
            const socket = net.connect(port, '127.0.0.1');
            socket.on('connect', () => {
                socket.destroy();
                resolve(true);
            });
            socket.on('error', () => resolve(false));
        });
        if (isOpen) {
            return;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('server never opened port ' + port);
}

// Build a fresh copy of the extension with stubbed Chrome APIs, so each test starts from its own storage and tab state.
function loadExtension() {
    const state = {
        'baseUrl': serverUrl,
        'detached': false,
        'evaluated': [],
        'local': { 'paired': true, 'pairingToken': BRIDGE_TOKEN },
        'pageOrigin': ARMED_ORIGIN,
        'runInPage': null,
        'session': {},
    };

    function storageArea(backing) {
        return {
            'get': async (key) => (key in backing ? { [key]: backing[key] } : {}),
            'remove': async (key) => {
                delete backing[key];
            },
            'set': async (values) => {
                Object.assign(backing, values);
            },
        };
    }

    const listener = { 'addListener': () => {} };
    const chrome = {
        'action': {
            'onClicked': listener,
            'setBadgeBackgroundColor': async () => {},
            'setBadgeText': async () => {},
            'setBadgeTextColor': async () => {},
            'setTitle': async () => {},
        },
        'debugger': {
            'detach': async () => {
                state.detached = true;
            },
            'onDetach': listener,
            'onEvent': listener,
            'sendCommand': async (target, method, params) => {
                state.evaluated.push(params.expression);

                // Hand the expression to the test's own page model, when it sets one.
                if (state.runInPage !== null) {
                    return state.runInPage(params.expression);
                } else if (params.expression === 'location.origin') {
                    return { 'result': { 'value': state.pageOrigin } };
                } else if (params.expression === 'location.href') {
                    return { 'result': { 'value': state.pageOrigin + '/' } };
                }
                return { 'result': { 'value': 'ran: ' + params.expression } };
            },
        },
        'runtime': { 'onMessage': listener, 'openOptionsPage': async () => {} },
        'storage': { 'local': storageArea(state.local), 'session': storageArea(state.session) },
    };

    // Route the extension's fixed address to whichever server the test points it at.
    const context = vm.createContext({
        'Array': Array,
        'chrome': chrome,
        'console': { 'log': () => {}, 'warn': () => {} },
        'crypto': globalThis.crypto,
        'Date': Date,
        'fetch': (url, options) => fetch(url.replace('http://127.0.0.1:8765', state.baseUrl), options),
        'JSON': JSON,
        'Number': Number,
        'Promise': Promise,
        'setTimeout': setTimeout,
        'String': String,
        'TextEncoder': TextEncoder,
        'Uint8Array': Uint8Array,
        'URL': URL,
    });
    vm.runInContext(fs.readFileSync(path.join(BRIDGE_ROOT, 'js', 'background.js'), 'utf8'), context);

    // Arm the tab only after loading: the script's own poll loop would otherwise run against the server alongside the test.
    state.session.armedTab = { 'expiresAt': Date.now() + 60 * 1000, 'origin': ARMED_ORIGIN, 'tabId': ARMED_TAB_ID };
    return { 'runNextCommand': vm.runInContext('runNextCommand', context), 'state': state };
}

// Queue a command file the way eval.sh does, with an id that sorts after any earlier one.
let commandCount = 0;
function queueCommand(code) {
    commandCount++;
    const id = `${Date.now()}-${process.pid}-${commandCount}`;
    fs.writeFileSync(path.join(bridgeDir, 'commands', id + '.js'), code, { 'mode': 0o600 });
    return id;
}

function readResult(id) {
    return JSON.parse(fs.readFileSync(path.join(bridgeDir, 'results', id + '.json'), 'utf8'));
}

before(async () => {
    for (const subdir of ['commands', 'sent', 'results']) {
        fs.mkdirSync(path.join(bridgeDir, subdir), { 'mode': 0o700 });
    }
    fs.chmodSync(bridgeDir, 0o700);

    const serverPort = await findFreePort();
    serverProcess = spawn('php', ['-S', `127.0.0.1:${serverPort}`, path.join(BRIDGE_ROOT, 'server.php')], {
        'env': { ...process.env, 'BRIDGE_DIR': bridgeDir, 'BRIDGE_TOKEN': BRIDGE_TOKEN },
        'stdio': 'ignore',
    });
    serverUrl = `http://127.0.0.1:${serverPort}`;
    await waitForPort(serverPort);

    // Play a program squatting on the port: answer every request with an unsigned 204.
    squatter = http.createServer((request, response) => {
        response.writeHead(204);
        response.end();
    });
    await new Promise((resolve) => squatter.listen(0, '127.0.0.1', resolve));
    squatterUrl = `http://127.0.0.1:${squatter.address().port}`;
});

after(async () => {
    serverProcess.kill();
    await new Promise((resolve) => squatter.close(resolve));
    fs.rmSync(bridgeDir, { 'force': true, 'recursive': true });
});

beforeEach(() => {
    for (const subdir of ['commands', 'sent', 'results']) {
        for (const file of fs.readdirSync(path.join(bridgeDir, subdir))) {
            fs.rmSync(path.join(bridgeDir, subdir, file));
        }
    }
});

test('idle poll to the real server counts as connected', async () => {
    const extension = loadExtension();
    const poll = await extension.runNextCommand(ARMED_TAB_ID);
    assert.equal(poll.connected, true);
});

test('unsigned 204 from a squatter does not count as connected', async () => {
    const extension = loadExtension();
    extension.state.baseUrl = squatterUrl;
    const poll = await extension.runNextCommand(ARMED_TAB_ID);
    assert.equal(poll.connected, false);
});

test('command on the armed site runs and counts as connected', async () => {
    const extension = loadExtension();
    const id = queueCommand('document.title');
    const poll = await extension.runNextCommand(ARMED_TAB_ID);
    assert.equal(poll.connected, true);
    assert.equal(readResult(id).value, 'ran: document.title');
});

test('command after the tab leaves the armed site is refused and disarms', async () => {
    const extension = loadExtension();
    extension.state.pageOrigin = 'https://elsewhere.test';
    const id = queueCommand('document.cookie');
    await extension.runNextCommand(ARMED_TAB_ID);
    assert.match(readResult(id).error, /left the site/);
    assert.equal(extension.state.evaluated.includes('document.cookie'), false);
    assert.equal(extension.state.detached, true);
    assert.equal(extension.state.session.armedTab, undefined);
});

// TODO: Drop the todo flag once runCommand checks the site and runs the command in one evaluation.

test(
    'command never runs on the site the page navigates to mid-command',
    { 'todo': 'site check and command run as separate evaluations' },
    async () => {
        const extension = loadExtension();
        const elsewherePage = {
            'document': { 'cookie': 'elsewhere-secret' },
            'location': { 'href': 'https://elsewhere.test/', 'origin': 'https://elsewhere.test' },
        };
        let page = {
            'document': { 'cookie': 'armed-secret' },
            'location': { 'href': ARMED_ORIGIN + '/', 'origin': ARMED_ORIGIN },
        };

        // Model real Chrome: once the page starts navigating, the debugger holds each later evaluation and runs it on the new document.
        // Start the navigation as the extension's first evaluation returns, the earliest gap a separate command evaluation leaves.
        extension.state.runInPage = (expression) => {
            let response;
            try {
                response = { 'result': { 'value': vm.runInNewContext(expression, page) } };
            } catch (error) {
                response = { 'exceptionDetails': { 'text': error.message } };
            }
            page = elsewherePage;
            return response;
        };
        const id = queueCommand('document.cookie');
        await extension.runNextCommand(ARMED_TAB_ID);
        assert.notEqual(readResult(id).value, 'elsewhere-secret');
    },
);

test('eval.sh prints control characters from the page as escapes', async () => {
    // Play the server: answer the command eval.sh queues with a result carrying C0, DEL and C1 controls.
    const pageValue = '\u009b31mred\u007f\u001b[0m 🟢';
    const resultBody = JSON.stringify({ 'id': 'x', 'url': ARMED_ORIGIN + '/', 'value': pageValue });
    const watcher = setInterval(() => {
        for (const file of fs.readdirSync(path.join(bridgeDir, 'commands'))) {
            if (file.endsWith('.js')) {
                fs.writeFileSync(path.join(bridgeDir, 'results', path.basename(file, '.js') + '.json'), resultBody);
            }
        }
    }, 20);
    let printed;
    try {
        const run = await promisify(execFile)(path.join(BRIDGE_ROOT, 'eval.sh'), ['document.title'], {
            'env': { ...process.env, 'BRIDGE_DIR': bridgeDir },
        });
        printed = run.stdout;
    } finally {
        clearInterval(watcher);
    }
    assert.doesNotMatch(printed, /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/);
    assert.equal(JSON.parse(printed).value, pageValue);
});
