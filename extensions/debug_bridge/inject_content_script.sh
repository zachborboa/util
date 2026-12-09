#!/usr/bin/env bash
# Run a content script from disk in the armed tab, so an edit can be tried before the installed extension picks it up.
#
# Usage:
#   ./inject_content_script.sh ../base/github/pull_file_cursor/content_script.js
#
# The installed copy keeps running beside the injected one, and each injection adds another; refresh the tab to drop them all.

set -o errexit
set -o nounset
set -o pipefail

source "$(dirname "$0")/queue_command.inc.sh"

if [[ $# -ne 1 ]]; then
    echo "Usage: $0 <content_script.js>" >&2
    exit 1
fi

script_path="$1"
script="$(cat "${script_path}")"

# Wrap the script in its own function scope: the bridge keeps one scope across commands, so a second injection would collide on every top-level const.
# End the script on its own line, so a trailing line comment can't swallow the closing brace.
code="(() => {"$'\n'
code+="${script}"$'\n'
code+="return \"Injected\";"$'\n'
code+="})()"

queue_command_and_print_result "js" "${code}"
