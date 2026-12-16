# Debug Bridge

Run JavaScript in the armed browser tab from a terminal, through a local server.

Keep the extension off at `chrome://extensions` except while debugging: it holds the `debugger` permission, which can run any code in any tab.

- Pair once: run the command on the extension's options page, which saves the pairing token to `~/.config/debug-bridge/token`.
  - The server signs each command with that token and the extension refuses any command without a valid signature, so another program listening on the port can't feed it code.
  - The token never crosses the wire, so a program that asks the server for commands can't learn it.
  - The signature covers the hand-out time, and the extension runs each command once and only while fresh, so a captured command can't be served again to read its result.
  - Each poll also signs a random id the server picks at every start, so a poll a program on the port collected while the server was down can't take a command once the server is back.
  - Arming opens the options page until the first command arrives with a valid signature, and again whenever a paired install gets a bad one.
- Start the server with `./start_server.sh`; it runs until stopped.
- Arm the tab to debug by clicking the extension's toolbar icon; Chrome shows its "started debugging this browser" bar.
  - The icon shows an amber `ON` while armed and waiting for the server.
  - The icon turns to a green `LIVE` once the server answers its signed polls with a signed reply, so the terminal can reach the tab and a program squatting on the port can't fake the green.
  - The tab's own console logs a green line when the link comes up and an amber one if the server drops.
  - The tab can sit in the background; commands still run in it.
  - Only the armed tab runs commands, and the arm lapses on its own after a while, when the tab closes or when it leaves the site it was armed on.
  - Each command checks that the tab is still on the armed site and runs pinned to the page it checked, so a command already on its way when the tab navigates away gets refused instead of running on the new site.
  - Pages without a real origin (`file:`, `data:`, `about:blank`) can't be armed.
  - Click the icon again, or press Cancel on Chrome's debugging bar, to disarm.
- Run an expression in that tab and print its result: `./eval.sh 'document.title'`, or pipe a longer script to `./eval.sh` on stdin
- Try an edited content script in that tab before the installed extension picks it up: `./inject_content_script.sh <content_script.js>`
  - Pass every file the manifest lists for a script that spans several, in the manifest's order.
  - Opt a script into retiring so the edit replaces the copy already running, the way `base/github/pull_file_cursor/content_script.js` does:
    - Register every listener with one `AbortController`'s signal.
    - Dispatch a retire event named for the script on load, before listening for it, so a new copy retires the old one.
    - Abort on that event and dispatch `base-content-script-retired`, which the inject script counts to report whether a copy stepped aside.
  - Reload the extension once after opting a script in, since the opt-in has to be in the installed copy to work.
  - Expect a script that hasn't opted in to keep running beside the edit, so a listener both copies add fires twice unless it skips events already handled (`event.defaultPrevented`).
  - Refresh the tab to drop every injected copy.
- Run the tests with `scripts/debug_bridge_test.sh` from the repo root; they drive `js/background.js` against the real `server.php` with Chrome's APIs stubbed, so they need node and php but no browser.
  - Race the site check against real navigations with `js/background_browser_test.mjs`, which needs Chrome for Testing and puppeteer-core, so it skips itself unless `CHROME_PATH` and `PUPPETEER_DIR` are set; its header records the last local results.

Commands get queued only as files under `$BRIDGE_DIR/commands`, never over HTTP, so a web page that finds the port can't run code through the bridge.

The server also refuses any request without the extension's `X-Debug-Bridge` header, which a web page can't send to localhost, so a page can't take queued commands.

A page allowed to reach localhost, or any other account on this machine, can still time its refused requests: the server answers one request at a time, so a refusal waits out the extension's held poll, which ends early when a command lands. That shows when a tab is armed and when commands get queued, never what they hold.

The extension signs each `/next` request and each result with the pairing token, and the server refuses any that fail the check, so another program on this machine can't take queued commands or plant a result for `./eval.sh` to print. A token mismatch shows as `Refusing /next` in the server's console.
