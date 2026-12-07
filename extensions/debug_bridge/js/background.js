// Run JavaScript queued on the local debug bridge server (server.php) in the armed tab, and post the result back.
// Keep the address and port in sync with host_permissions in manifest.json.
const DEBUG_BRIDGE_URL = 'http://127.0.0.1:8765';

// Send this header with every request, so the server can tell the extension from a web page: a page can't add a custom header to a localhost request.
const DEBUG_BRIDGE_HEADERS = { 'X-Debug-Bridge': '1' };

// Ask for the next command this often while a tab is armed, so a queued command runs about as soon as it lands.
const DEBUG_BRIDGE_POLL_MS = 1000;

// Wait this long after the server fails to answer: short enough that a server started after the arm click gets picked up within moments.
const DEBUG_BRIDGE_RETRY_MS = 2000;

// Keep a tab armed this long after the toolbar click: long enough for a debugging session, short enough that a forgotten arm lapses on its own.
const ARM_DURATION_MS = 30 * 60 * 1000;

// Refuse a command handed out longer ago than this: a real one runs within a second of hand-out, so anything older was held back.
const COMMAND_MAX_AGE_MS = 60 * 1000;

const ARM_TITLE = 'Arm Debug Bridge for this tab';

// Show whether the server is answering signed polls, so a glance at the toolbar says the terminal can reach the tab.
const ARMED_WAITING_BADGE = {
    'color': '#f59e0b',
    'text': 'ON',
    'textColor': '#000000',
    'title': 'Disarm Debug Bridge (armed for this tab; waiting for the server)',
};
const ARMED_CONNECTED_BADGE = {
    'color': '#16a34a',
    'text': 'LIVE',
    'textColor': '#ffffff',
    'title': 'Disarm Debug Bridge (armed for this tab; server connected)',
};

let debugBridgePolling = false;

// Evaluate through the debugger protocol: extension code can't eval, and the page's own policy blocks injected scripts.
async function evaluateInTab(tabId, code) {
    try {
        const response = await chrome.debugger.sendCommand({ 'tabId': tabId }, 'Runtime.evaluate', {
            'awaitPromise': true,
            'expression': code,
            'returnByValue': true,
        });
        if (response.exceptionDetails !== undefined) {
            const exception = response.exceptionDetails.exception;
            return { 'error': exception !== undefined ? exception.description : response.exceptionDetails.text };
        }
        return { 'value': response.result.value };
    } catch (error) {
        return { 'error': error.message };
    }
}

// Make the pairing token once per install; the user saves it from the options page into the file start_server.sh reads.
async function getPairingToken() {
    const stored = await chrome.storage.local.get('pairingToken');
    if (stored.pairingToken !== undefined) {
        return stored.pairingToken;
    }
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const pairingToken = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    await chrome.storage.local.set({ 'pairingToken': pairingToken });
    return pairingToken;
}

// Decode a hex string into bytes, or return null when it isn't one, so a malformed signature fails the check instead of throwing.
function hexToBytes(hex) {
    if (typeof hex !== 'string') {
        return null;
    } else if (!/^([0-9a-f]{2})+$/.test(hex)) {
        return null;
    }
    return new Uint8Array(hex.match(/../g).map((pair) => parseInt(pair, 16)));
}

// Key signatures by the token text, as server.php's hash_hmac uses it.
async function importPairingKey(pairingToken) {
    return crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(pairingToken),
        { 'hash': 'SHA-256', 'name': 'HMAC' },
        false,
        ['sign', 'verify'],
    );
}

// Sign text for the server, which checks it before handing out a command or saving a result.
async function signText(pairingToken, text) {
    const key = await importPairingKey(pairingToken);
    const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
    return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Check the server's signature over text, or return false when the signature is missing or malformed.
async function isSignedByServer(pairingToken, text, signatureHex) {
    const signature = hexToBytes(signatureHex);
    if (signature === null) {
        return false;
    }
    const key = await importPairingKey(pairingToken);
    return crypto.subtle.verify('HMAC', key, signature, new TextEncoder().encode(text));
}

// Check the server's signature over the command.
// Let crypto.subtle.verify compare, since it runs in constant time.
async function hasValidSignature(command, pairingToken) {
    const signature = hexToBytes(command.signature);
    if (signature === null) {
        return false;
    }
    const key = await importPairingKey(pairingToken);
    const signedText = 'command\n' + String(command.id) + '\n' + String(command.issuedAt) + '\n' + String(command.code);
    return crypto.subtle.verify('HMAC', key, signature, new TextEncoder().encode(signedText));
}

// Accept each command once, in hand-out order and while fresh, so a program on the port can't replay a captured command to read its result.
// Keep the mark in local storage: session storage clears on a browser restart, which would let old commands run again.
async function isFresh(command) {
    const stored = await chrome.storage.local.get('lastIssuedAt');
    if (!Number.isSafeInteger(command.issuedAt)) {
        return false;
    } else if (Date.now() - command.issuedAt > COMMAND_MAX_AGE_MS) {
        return false;
    } else if (stored.lastIssuedAt === undefined) {
        return true;
    } else if (command.issuedAt <= stored.lastIssuedAt) {
        return false;
    }
    return true;
}

// Run a command only when the pairing token signed it, so another program listening on the port can't feed code to the tab.
// Read the tab's URL only after the check, so a server without the token never learns where the tab is.
async function runCommand(tabId, command) {
    const pairingToken = await getPairingToken();
    if (!(await hasValidSignature(command, pairingToken))) {
        console.warn('Debug Bridge: refused a command without a valid signature');
        await forgetPairing();
        return { 'error': "refused: BRIDGE_TOKEN doesn't match the token on the extension's options page" };
    } else if (!(await isFresh(command))) {
        console.warn('Debug Bridge: refused a replayed or stale command');
        return {
            'error':
                'refused: command already ran or was handed out too long ago; check the system clock if this repeats',
        };
    }
    await chrome.storage.local.set({ 'lastIssuedAt': command.issuedAt, 'paired': true });

    const armedTab = await getArmedTab();
    if (armedTab === null) {
        return { 'error': 'refused: the tab is no longer armed' };
    } else if (armedTab.tabId !== tabId) {
        return { 'error': 'refused: another tab is armed now' };
    }

    // Check the tab's site in the same evaluation that runs the command: the navigation listener disarms asynchronously,
    // and Chrome runs an evaluation sent during a navigation on the new page, so a separate check can pass on the old one.
    const outcome = await evaluateInTab(tabId, buildSiteCheckedCommand(armedTab.origin, command.code));
    if (outcome.error !== undefined) {
        return outcome;
    } else if (outcome.value.leftArmedSite) {
        console.warn('Debug Bridge: refused a command after the tab left the armed site');
        await disarm(tabId);
        return { 'error': 'refused: the tab left the site it was armed on, so it was disarmed' };
    }
    return { 'url': outcome.value.url, 'value': outcome.value.value };
}

// Build one expression that checks the site, reads the URL and starts the command in a single task, which no navigation can split.
// Read location.origin, which the page can't redefine; run the code through indirect eval, which keeps it global code whose last statement is the result.
function buildSiteCheckedCommand(armedOrigin, code) {
    return `(async () => {
    if (location.origin !== ${JSON.stringify(armedOrigin)}) {
        return { 'leftArmedSite': true };
    }
    return { 'leftArmedSite': false, 'url': location.href, 'value': await (0, eval)(${JSON.stringify(code)}) };
})()`;
}

// Treat the install as paired once a command carries a valid signature: nothing else proves the user saved the token file.
async function isPaired() {
    const stored = await chrome.storage.local.get('paired');
    return stored.paired === true;
}

// Reopen the options page when a paired install starts getting the wrong token, so the save command is at hand; skip it while unpaired, since the arm click already opened it.
async function forgetPairing() {
    const paired = await isPaired();
    await chrome.storage.local.set({ 'paired': false });
    if (paired) {
        await chrome.runtime.openOptionsPage();
    }
}

// Read the armed tab from session storage, which survives the background worker stopping but not a browser restart.
async function getArmedTab() {
    const stored = await chrome.storage.session.get('armedTab');
    if (stored.armedTab === undefined) {
        return null;
    }
    return stored.armedTab;
}

// Attach the debugger for the whole arm: commands then skip a per-command attach, and the open session keeps this worker alive between polls.
async function arm(tab) {
    // Refuse a page without a real origin (file:, data:, about:blank): all of them share "null", so the site checks couldn't tell them apart.
    const origin = new URL(tab.url).origin;
    if (origin === 'null') {
        console.warn('Debug Bridge: refused to arm a page without an origin: ' + tab.url);
        return;
    }

    const target = { 'tabId': tab.id };
    try {
        await chrome.debugger.attach(target, '1.3');
    } catch (error) {
        console.warn('Debug Bridge: attach failed: ' + error.message);
        return;
    }

    // Report navigation, so leaving the armed site disarms right away rather than at the next command.
    await chrome.debugger.sendCommand(target, 'Page.enable');
    await chrome.storage.session.set({
        'armedTab': {
            'expiresAt': Date.now() + ARM_DURATION_MS,
            'origin': origin,
            'tabId': tab.id,
        },
    });
    await showArmed(tab.id, ARMED_WAITING_BADGE);
    pollDebugBridge();

    // Open the options page until pairing is proven, so the save command is one click away when start_server.sh can't find the token.
    if (!(await isPaired())) {
        await chrome.runtime.openOptionsPage();
    }
}

async function forgetArm() {
    await chrome.storage.session.remove('armedTab');
}

// Paint the badge only while the tab is still armed, so a poll that lands after a disarm can't turn the badge back on.
async function showArmed(tabId, badge) {
    const armedTab = await getArmedTab();
    if (armedTab === null) {
        return;
    } else if (armedTab.tabId !== tabId) {
        return;
    }
    await chrome.action.setBadgeBackgroundColor({ 'color': badge.color, 'tabId': tabId });
    await chrome.action.setBadgeTextColor({ 'color': badge.textColor, 'tabId': tabId });
    await chrome.action.setBadgeText({ 'tabId': tabId, 'text': badge.text });
    await chrome.action.setTitle({ 'tabId': tabId, 'title': badge.title });
}

async function showDisarmed(tabId) {
    await chrome.action.setBadgeText({ 'tabId': tabId, 'text': '' });
    await chrome.action.setTitle({ 'tabId': tabId, 'title': ARM_TITLE });
}

async function disarm(tabId) {
    // Carry on when the session is already gone (a worker restart can drop it), so the arm never gets stuck on.
    try {
        await chrome.debugger.detach({ 'tabId': tabId });
    } catch (error) {
        console.warn('Debug Bridge: detach failed: ' + error.message);
    }
    await forgetArm();
    await showDisarmed(tabId);
}

// Log to the armed tab's own console when the server link comes up or drops, so DevTools shows the link without opening the worker's console.
async function logConnectionInTab(tabId, connected) {
    const message = connected
        ? '%c🟢 Debug Bridge: connected to the server'
        : '%c🟠 Debug Bridge: lost the server; waiting for it to come back';
    const style = connected ? 'color: #16a34a; font-weight: bold' : 'color: #f59e0b; font-weight: bold';
    await evaluateInTab(tabId, 'console.log(' + JSON.stringify(message) + ', ' + JSON.stringify(style) + ')');
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

// Run the next queued command, if there is one, and return how long to wait before asking again.
// Count the server as connected only when its answer carries the pairing token's signature: any program on the port can answer 200 or 204.
async function runNextCommand(tabId) {
    try {
        const pairingToken = await getPairingToken();

        // Sign the current time, so the server hands commands only to this extension.
        const signedAt = String(Date.now());
        const nextSignature = await signText(pairingToken, 'next\n' + signedAt);
        const response = await fetch(DEBUG_BRIDGE_URL + '/next', {
            'headers': { ...DEBUG_BRIDGE_HEADERS, 'X-Debug-Bridge-Auth': signedAt + '.' + nextSignature },
        });

        // Treat a refusal as a token mismatch, so a paired install reopens the options page.
        if (response.status === 403) {
            await forgetPairing();
            return { 'connected': false, 'delayMs': DEBUG_BRIDGE_POLL_MS };
        } else if (response.status === 204) {
            const idleSignature = response.headers.get('X-Debug-Bridge-Signature');
            const signedIdle = await isSignedByServer(pairingToken, 'idle\n' + signedAt, idleSignature);
            return { 'connected': signedIdle, 'delayMs': DEBUG_BRIDGE_POLL_MS };
        } else if (response.status !== 200) {
            return { 'connected': false, 'delayMs': DEBUG_BRIDGE_POLL_MS };
        }
        const command = await response.json();

        // Answer only a command the pairing token signed: the result carries the command's id, so answering a forged one would sign an id of a squatter's choosing for it to plant later.
        // Send nothing back, since a server that holds the token would have signed the command.
        if (!(await hasValidSignature(command, pairingToken))) {
            console.warn('Debug Bridge: refused a command without a valid signature');
            await forgetPairing();
            return { 'connected': false, 'delayMs': DEBUG_BRIDGE_POLL_MS };
        }
        const result = await runCommand(tabId, command);

        // Sign the result, so the server saves only what this extension sent.
        const body = JSON.stringify({ 'id': command.id, ...result });
        const resultSignature = await signText(pairingToken, 'result\n' + body);
        await fetch(DEBUG_BRIDGE_URL + '/result', {
            'body': body,
            'headers': { ...DEBUG_BRIDGE_HEADERS, 'X-Debug-Bridge-Signature': resultSignature },
            'method': 'POST',
        });
        return { 'connected': true, 'delayMs': DEBUG_BRIDGE_POLL_MS };
    } catch (error) {
        return { 'connected': false, 'delayMs': DEBUG_BRIDGE_RETRY_MS };
    }
}

// Poll the server for as long as a tab stays armed, one loop at a time, until the arm ends or lapses.
async function pollDebugBridge() {
    if (debugBridgePolling) {
        return;
    }

    debugBridgePolling = true;

    // Log only when the link changes, keyed by tab so arming another tab logs its own connect.
    let connectedTabId = null;
    try {
        while (true) {
            const armedTab = await getArmedTab();
            if (armedTab === null) {
                break;
            } else if (Date.now() > armedTab.expiresAt) {
                await disarm(armedTab.tabId);
                break;
            }
            const poll = await runNextCommand(armedTab.tabId);
            await showArmed(armedTab.tabId, poll.connected ? ARMED_CONNECTED_BADGE : ARMED_WAITING_BADGE);
            if (poll.connected && connectedTabId !== armedTab.tabId) {
                await logConnectionInTab(armedTab.tabId, true);
                connectedTabId = armedTab.tabId;
            } else if (!poll.connected && connectedTabId === armedTab.tabId) {
                await logConnectionInTab(armedTab.tabId, false);
                connectedTabId = null;
            }
            await sleep(poll.delayMs);
        }
    } finally {
        debugBridgePolling = false;
    }
}

// Toggle the arm on the clicked tab, moving it off any other tab first so only one tab is ever armed.
chrome.action.onClicked.addListener(async function (tab) {
    const armedTab = await getArmedTab();
    if (armedTab === null) {
        await arm(tab);
    } else if (armedTab.tabId === tab.id) {
        await disarm(tab.id);
    } else {
        await disarm(armedTab.tabId);
        await arm(tab);
    }
});

// Disarm when the armed tab's top frame leaves the site it was armed on.
chrome.debugger.onEvent.addListener(async function (source, method, params) {
    if (method !== 'Page.frameNavigated') {
        return;
    } else if (params.frame.parentId !== undefined) {
        return;
    }

    const armedTab = await getArmedTab();
    if (armedTab === null) {
        return;
    } else if (armedTab.tabId !== source.tabId) {
        return;
    } else if (new URL(params.frame.url).origin === armedTab.origin) {
        return;
    }
    await disarm(source.tabId);
});

// Forget the arm when Chrome ends the debugging session itself: the tab closed, or the user pressed Cancel on the debugging bar.
chrome.debugger.onDetach.addListener(async function (source, reason) {
    const armedTab = await getArmedTab();
    if (armedTab === null) {
        return;
    } else if (armedTab.tabId !== source.tabId) {
        return;
    }
    await forgetArm();

    // Reset the badge only while the tab still exists; a closed tab has no badge left to reset.
    if (reason !== 'target_closed') {
        await showDisarmed(source.tabId);
    }
});

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (message.type === 'get-pairing-token') {
        getPairingToken().then(sendResponse);

        // Keep the channel open for the asynchronous reply.
        return true;
    }
});

// Resume polling if the worker restarts while a tab is armed; the open debugger session normally keeps it alive, so this covers an unexpected stop.
pollDebugBridge();
