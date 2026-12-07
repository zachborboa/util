#!/usr/bin/env bash
# Run the Debug Bridge tests against the real server.php; they need node and php.

set -o errexit
set -o nounset
set -o pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

node --test "${repo_root}/extensions/debug_bridge/js/background_test.mjs"
