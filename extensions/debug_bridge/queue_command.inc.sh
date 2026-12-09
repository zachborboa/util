# Queue a command for the debug bridge and print its result once the armed tab answers.
#
# Usage, from a sibling script:
#   source "$(dirname "$0")/queue_command.inc.sh"
#   queue_command_and_print_result "js" "document.title"

# Default the queue directory, so neither the server nor the clients need it spelled out.
# Keep it under the home directory: anyone who can write a file into it runs code in the armed tab, and /tmp is shared by every account.
export BRIDGE_DIR="${BRIDGE_DIR:-${HOME}/.cache/debug-bridge}"

# Create every queue file and directory readable by this account alone, since commands and results can hold page data.
umask 077

# Wait this long for a result: long enough to start the server or arm a tab after queueing.
timeout_seconds=30

queue_command_and_print_result() {
    local extension="$1"
    local content="$2"
    local id
    local commands_dir
    local result_file
    local deadline

    id="$(date +%s)-$$-${RANDOM}"
    commands_dir="${BRIDGE_DIR}/commands"
    result_file="${BRIDGE_DIR}/results/${id}.json"

    # Write under a temporary name first, so the server never hands out a half-written command.
    mkdir -p "${commands_dir}"
    printf '%s' "${content}" >"${commands_dir}/${id}.tmp"
    mv "${commands_dir}/${id}.tmp" "${commands_dir}/${id}.${extension}"

    # Count against the clock rather than the checks made, so the check interval can change on its own.
    deadline=$((SECONDS + timeout_seconds))
    while ((SECONDS < deadline)); do
        if [[ -f "${result_file}" ]]; then
            # Escape control characters as JSON \u escapes: the armed page shapes the result, and JSON.stringify leaves DEL and the C1 range raw for the terminal to act on.
            perl \
                -p \
                -e 's/[\x00-\x09\x0b-\x1f\x7f]/sprintf("\\u%04x", ord($&))/ge; s/\xc2([\x80-\x9f])/sprintf("\\u%04x", ord($1))/ge' \
                "${result_file}"
            echo
            return 0
        fi

        # Check often: the bridge answers within tens of milliseconds, so a coarse interval would be most of the wait.
        sleep 0.01
    done

    echo "No result after ${timeout_seconds}s; is a tab armed and is the server running?" >&2
    rm -f "${commands_dir}/${id}.${extension}"
    return 1
}
