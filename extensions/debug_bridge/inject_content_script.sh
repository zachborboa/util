#!/usr/bin/env bash
# Run a content script from disk in the armed tab, so an edit can be tried before the installed extension picks it up.
#
# Usage:
#   ./inject_content_script.sh ../base/github/pull_file_cursor/content_script.js
#
# Pass every file the manifest lists for the script, in the manifest's order, when it spans several:
#   ./inject_content_script.sh <first_file.js> <second_file.js>
#
# A script that opts into retiring (see the README) replaces the copy already running; any other runs beside it until the tab is refreshed.

set -o errexit
set -o nounset
set -o pipefail

source "$(dirname "$0")/queue_command.inc.sh"

if [[ $# -lt 1 ]]; then
    echo "Usage: $0 <content_script.js> [<content_script.js> ...]" >&2
    exit 1
fi

# Join the files into one script, so a later file sees the constants an earlier one declares, as it does in the extension.
script=""
for script_path in "$@"; do
    script+="$(cat "${script_path}")"$'\n'
done

# Count the copies that announce their retirement while the script loads, so the output says whether the edit replaced the running copy.
# Wrap the script in its own function scope: the bridge keeps one scope across commands, so a second injection would collide on every top-level const.
# End the script on its own line, so a trailing line comment can't swallow the closing brace.
code="(() => {"$'\n'
code+="let retiredCount = 0;"$'\n'
code+="function countRetired() {"$'\n'
code+="    retiredCount++;"$'\n'
code+="}"$'\n'
code+="document.addEventListener(\"base-content-script-retired\", countRetired);"$'\n'
code+="try {"$'\n'
code+="    (() => {"$'\n'
code+="${script}"$'\n'
code+="    })();"$'\n'
code+="} finally {"$'\n'
code+="    document.removeEventListener(\"base-content-script-retired\", countRetired);"$'\n'
code+="}"$'\n'
code+="if (retiredCount === 0) {"$'\n'
code+="    return \"Injected beside the running copy, which never opted into retiring; reload the extension and refresh the tab\";"$'\n'
code+="}"$'\n'
code+="return \"Injected; retired the running copy\";"$'\n'
code+="})()"

queue_command_and_print_result "js" "${code}"
