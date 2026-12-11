#!/usr/bin/env bash
# Start the debug bridge server with the pairing token saved from the extension's options page.
#
# Usage:
#   ./start_server.sh
#
# Runs until stopped; queue commands from another shell with ./eval.sh.

set -o errexit
set -o nounset
set -o pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"

# Pick up the BRIDGE_DIR default and the private umask shared with the clients.
source "${script_dir}/queue_command.inc.sh"

# Keep the address and port in sync with DEBUG_BRIDGE_URL in js/background.js and host_permissions in manifest.json.
address=127.0.0.1
port=8765
token_file="${HOME}/.config/debug-bridge/token"

if [[ ! -f "${token_file}" ]]; then
    echo "No pairing token at ${token_file}; save it with the command on the extension's options page." >&2
    exit 1
fi

BRIDGE_TOKEN="$(cat "${token_file}")"
export BRIDGE_TOKEN

# Pick a fresh id for this run, which every poll signs, so a poll a program on the port collected while the server was down gets refused.
BRIDGE_RUN_ID="$(openssl rand -hex 16)"
export BRIDGE_RUN_ID

# Delete queue files older than a day: results can hold page data, and nothing else clears them before a reboot.
mkdir -p "${BRIDGE_DIR}"
find "${BRIDGE_DIR}" \
    -type "f" \
    -mtime +0 \
    -delete

# Delete every queue file once the server stops; the day-old sweep above catches what a kill -9 or crash skips.
clear_queue() {
    find "${BRIDGE_DIR}" \
        -type "f" \
        -delete
}
trap clear_queue EXIT

# Bind one address rather than localhost, which takes only one of IPv4 and IPv6 and leaves the other free for another program to listen on the same port.
php -S "${address}:${port}" "${script_dir}/server.php" &
server_pid=$!

# Stop the server on any signal the script gets: a background child ignores Ctrl+C and a plain kill would orphan it.
stop_server() {
    kill "${server_pid}"
}
trap stop_server HUP INT TERM

wait "${server_pid}"
