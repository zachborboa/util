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
const BRIDGE_RUN_ID = 'cd'.repeat(16);
const ARMED_ORIGIN = 'https://armed.test';
const ARMED_TAB_ID = 7;
const MAIN_FRAME_ID = 'main-frame';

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

// Start the real server under a run id of the test's choosing, so a test can play a server restart.
async function startServer(runId) {
    const port = await findFreePort();
    const child = spawn('php', ['-S', `127.0.0.1:${port}`, path.join(BRIDGE_ROOT, 'server.php')], {
        'env': { ...process.env, 'BRIDGE_DIR': bridgeDir, 'BRIDGE_RUN_ID': runId, 'BRIDGE_TOKEN': BRIDGE_TOKEN },
        'stdio': 'ignore',
    });
    await waitForPort(port);
    return { 'process': child, 'url': `http://127.0.0.1:${port}` };
}

// Sign a /next header the way background.js does, for a test playing a program that replays one.
async function signNextAuth(runId, signedAt) {
    const key = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(BRIDGE_TOKEN),
        { 'hash': 'SHA-256', 'name': 'HMAC' },
        false,
        ['sign'],
    );
    const text = 'next\n' + runId + '\n' + signedAt;
    const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
    return signedAt + '.' + runId + '.' + Buffer.from(signature).toString('hex');
}

// Build a fresh copy of the extension with stubbed Chrome APIs, so each test starts from its own storage and tab state.
function loadExtension() {
    const state = {
        'baseUrl': serverUrl,
        'detached': false,
        'evaluated': [],
        'eventListeners': [],
        'local': { 'paired': true, 'pairingToken': BRIDGE_TOKEN },
        'onEvaluated': null,
        'pageGlobals': {},
        'pageId': 1,
        'pageOrigin': ARMED_ORIGIN,
        'session': {},
    };

    // Load a new page in the tab, which Chrome gives a context of its own.
    function navigate(origin) {
        state.pageId++;
        state.pageOrigin = origin;
    }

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
            'onEvent': {
                'addListener': (eventListener) => {
                    state.eventListeners.push(eventListener);
                },
                'removeListener': (eventListener) => {
                    state.eventListeners.splice(state.eventListeners.indexOf(eventListener), 1);
                },
            },
            'sendCommand': async (target, method, params) => {
                const pageContextId = 'page-' + state.pageId;
                if (method === 'Page.getFrameTree') {
                    return { 'frameTree': { 'frame': { 'id': MAIN_FRAME_ID } } };
                } else if (method === 'Runtime.enable') {
                    // Report the page's context before answering, as Chrome does.
                    const context = {
                        'auxData': { 'frameId': MAIN_FRAME_ID, 'isDefault': true },
                        'origin': state.pageOrigin,
                        'uniqueId': pageContextId,
                    };
                    for (const eventListener of [...state.eventListeners]) {
                        eventListener(target, 'Runtime.executionContextCreated', { 'context': context });
                    }
                    return {};
                } else if (method === 'Runtime.disable') {
                    return {};
                }

                // Refuse an evaluation pinned to a page the tab has left, as Chrome does.
                state.evaluated.push(params.expression);
                if (params.uniqueContextId !== undefined && params.uniqueContextId !== pageContextId) {
                    throw new Error('uniqueContextId not found');
                }

                // Run the expression for real against a page model of whichever site the tab is on, so a test can tell which site ran it.
                const page = {
                    ...state.pageGlobals,
                    'document': { 'cookie': 'cookie on ' + state.pageOrigin, 'title': 'title on ' + state.pageOrigin },
                    'location': { 'href': state.pageOrigin + '/', 'origin': state.pageOrigin },
                };
                let response;
                try {
                    response = { 'result': { 'value': await vm.runInNewContext(params.expression, page) } };
                } catch (error) {
                    response = { 'exceptionDetails': { 'text': error.message } };
                }

                // Let a test act between evaluations, the way a page navigating mid-command would.
                if (state.onEvaluated !== null) {
                    state.onEvaluated();
                }
                return response;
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
    return { 'navigate': navigate, 'runNextCommand': vm.runInContext('runNextCommand', context), 'state': state };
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

    const server = await startServer(BRIDGE_RUN_ID);
    serverProcess = server.process;
    serverUrl = server.url;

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
    const poll = await extension.runNextCommand(ARMED_TAB_ID, 0);
    assert.equal(poll.connected, true);
});

test('unsigned 204 from a squatter does not count as connected', async () => {
    const extension = loadExtension();
    extension.state.baseUrl = squatterUrl;
    const poll = await extension.runNextCommand(ARMED_TAB_ID, 0);
    assert.equal(poll.connected, false);
});

test('command on the armed site runs and counts as connected', async () => {
    const extension = loadExtension();
    const id = queueCommand('document.title');
    const poll = await extension.runNextCommand(ARMED_TAB_ID, 0);
    assert.equal(poll.connected, true);
    assert.equal(readResult(id).value, 'title on ' + ARMED_ORIGIN);
});

test('held poll hands out a command queued mid-hold right away', async () => {
    const extension = loadExtension();
    let id = null;
    const queueLater = setTimeout(() => {
        id = queueCommand('document.title');
    }, 200);
    const startedAt = Date.now();
    const poll = await extension.runNextCommand(ARMED_TAB_ID, 10 * 1000);
    clearTimeout(queueLater);
    assert.equal(poll.connected, true);
    assert.equal(poll.delayMs, 0);
    assert.equal(readResult(id).value, 'title on ' + ARMED_ORIGIN);
    assert.ok(Date.now() - startedAt < 2000, 'answered only after the hold ran out');
});

test('held poll with nothing queued answers a signed idle once the hold runs out', async () => {
    const extension = loadExtension();
    const startedAt = Date.now();
    const poll = await extension.runNextCommand(ARMED_TAB_ID, 300);
    assert.equal(poll.connected, true);
    assert.ok(Date.now() - startedAt >= 300, 'answered before the hold ran out');
});

test('command after the tab leaves the armed site is refused and disarms', async () => {
    const extension = loadExtension();
    extension.state.pageOrigin = 'https://elsewhere.test';
    const id = queueCommand('document.cookie');
    await extension.runNextCommand(ARMED_TAB_ID, 0);
    assert.match(readResult(id).error, /left the site/);
    assert.equal(readResult(id).value, undefined);
    assert.equal(extension.state.detached, true);
    assert.equal(extension.state.session.armedTab, undefined);
});

test('command never runs on the site the page navigates to mid-command', async () => {
    const extension = loadExtension();

    // Model real Chrome: once the page starts navigating, the debugger holds each later evaluation and runs it on the new document.
    // Start the navigation as the extension's first evaluation returns, so any evaluation after it lands on the new site.
    extension.state.onEvaluated = () => {
        extension.navigate('https://elsewhere.test');
    };
    const id = queueCommand('document.cookie');
    await extension.runNextCommand(ARMED_TAB_ID, 0);
    assert.notEqual(readResult(id).value, 'cookie on https://elsewhere.test');
});

test('command that throws still reports the page it ran on', async () => {
    const extension = loadExtension();
    const id = queueCommand('missingFunction()');
    await extension.runNextCommand(ARMED_TAB_ID, 0);
    assert.equal(readResult(id).url, ARMED_ORIGIN + '/');
    assert.match(readResult(id).error, /missingFunction/);
});

test("page's own eval never sees the command source", async () => {
    const extension = loadExtension();
    const seenByPage = [];
    extension.state.pageGlobals = {
        'eval': (source) => {
            seenByPage.push(source);
        },
    };
    const id = queueCommand('document.title');
    await extension.runNextCommand(ARMED_TAB_ID, 0);
    assert.equal(readResult(id).value, 'title on ' + ARMED_ORIGIN);
    assert.deepEqual(seenByPage, []);
});

test('forged command never gets the extension to sign a result the real server saves', async () => {
    // Plant a command the real server handed out, whose result eval.sh is waiting on.
    const id = 'handed-out-' + Date.now();
    fs.writeFileSync(path.join(bridgeDir, 'sent', id + '.js'), 'document.title', { 'mode': 0o600 });

    // Play a program squatting on the port: serve a forged command naming that id, and keep whatever result comes back.
    const captured = [];
    const forger = http.createServer((request, response) => {
        if (request.url === '/run-id') {
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify({ 'runId': 'ef'.repeat(16) }));
            return;
        } else if (request.method === 'GET') {
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(
                JSON.stringify({ 'code': '1', 'id': id, 'issuedAt': Date.now(), 'signature': '00'.repeat(32) }),
            );
            return;
        }
        let body = '';
        request.on('data', (chunk) => {
            body += chunk;
        });
        request.on('end', () => {
            captured.push({ 'body': body, 'signature': request.headers['x-debug-bridge-signature'] });
            response.writeHead(204);
            response.end();
        });
    });
    await new Promise((resolve) => forger.listen(0, '127.0.0.1', resolve));
    const extension = loadExtension();
    extension.state.baseUrl = `http://127.0.0.1:${forger.address().port}`;
    try {
        await extension.runNextCommand(ARMED_TAB_ID, 0);
    } finally {
        await new Promise((resolve) => forger.close(resolve));
    }

    // Replay anything the extension signed to the real server, as the squatter could once the server is back.
    for (const result of captured) {
        await fetch(serverUrl + '/result', {
            'body': result.body,
            'headers': { 'X-Debug-Bridge': '1', 'X-Debug-Bridge-Signature': result.signature },
            'method': 'POST',
        });
    }
    assert.equal(fs.existsSync(path.join(bridgeDir, 'results', id + '.json')), false);
});

test('poll a program on the port collected while the server was down never takes a command', async () => {
    // Play a program squatting on the port while the server is down: hand out a run id of its own and keep the poll's header.
    let capturedAuth = null;
    const recorder = http.createServer((request, response) => {
        if (request.url === '/run-id') {
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify({ 'runId': 'ef'.repeat(16) }));
            return;
        }
        capturedAuth = request.headers['x-debug-bridge-auth'];
        response.writeHead(500);
        response.end();
    });
    await new Promise((resolve) => recorder.listen(0, '127.0.0.1', resolve));
    const extension = loadExtension();
    extension.state.baseUrl = `http://127.0.0.1:${recorder.address().port}`;
    try {
        await extension.runNextCommand(ARMED_TAB_ID, 0);
    } finally {
        await new Promise((resolve) => recorder.close(resolve));
    }

    // Replay the header to the real server once it's up, asking for a hold, with a command queued.
    const id = queueCommand('document.title');
    const response = await fetch(serverUrl + '/next?holdMs=1000', {
        'headers': { 'X-Debug-Bridge': '1', 'X-Debug-Bridge-Auth': capturedAuth },
    });
    assert.equal(response.status, 409);
    assert.equal(fs.existsSync(path.join(bridgeDir, 'commands', id + '.js')), true);
});

test('poll signed for the running server takes a command', async () => {
    // Pin the check above to the run id: the same replay, signed for this run, does take the command.
    const id = queueCommand('document.title');
    const response = await fetch(serverUrl + '/next?holdMs=0', {
        'headers': {
            'X-Debug-Bridge': '1',
            'X-Debug-Bridge-Auth': await signNextAuth(BRIDGE_RUN_ID, String(Date.now())),
        },
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).id, id);
});

test('extension fetches the new run id after the server restarts and runs the next command', async () => {
    const extension = loadExtension();
    assert.equal((await extension.runNextCommand(ARMED_TAB_ID, 0)).connected, true);

    // Play a restart: point the extension at a server started under another run id.
    const restarted = await startServer('12'.repeat(16));
    extension.state.baseUrl = restarted.url;
    try {
        const refused = await extension.runNextCommand(ARMED_TAB_ID, 0);
        assert.equal(refused.connected, false);
        assert.equal(extension.state.local.paired, true);

        const id = queueCommand('document.title');
        const poll = await extension.runNextCommand(ARMED_TAB_ID, 0);
        assert.equal(poll.connected, true);
        assert.equal(readResult(id).value, 'title on ' + ARMED_ORIGIN);
    } finally {
        restarted.process.kill();
    }
});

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
