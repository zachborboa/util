<?php
// Serve the debug bridge: hand queued JavaScript to the extension and save what it sends back.
//
// Usage:
//   ./start_server.sh
//   ./eval.sh 'document.title'
//
// Commands get queued only as files under $BRIDGE_DIR/commands, never over HTTP, so a web page that finds the port can't run code through the bridge.
// Sign every command with the token, so the extension can tell this server from any other program listening on the port.
// Never send the token itself, and serve /next and /result only to requests the extension signed, so no other local program can read commands or plant results.

// Accept a signed /next request for this long: the extension signs it right before sending, so an older one was captured and held back.
const NEXT_MAX_AGE_MS = 10 * 1000;

// Cap the hold the extension asks for: the built-in server answers one request at a time, so a held request from a stopped worker blocks the next poll until it ends.
const NEXT_MAX_HOLD_MS = 25 * 1000;

// Check the queue this often while holding /next: short enough that a command waits no noticeable time, long enough that an idle hold barely touches the disk.
const QUEUE_CHECK_US = 20 * 1000;

// Print a line to the server's console, beside PHP's own request log, so each command handed out leaves a visible record.
function log_line(string $message): void
{
    file_put_contents('php://stderr', $message . "\n");
}

// Squeeze text onto one short line, so a long payload can't flood the console.
function preview(string $text): string
{
    $one_line = preg_replace('/\s+/', ' ', $text);

    // Escape control characters, the two-byte C1 range included: the armed page shapes result text, and a terminal can act on them.
    $escaped = preg_replace_callback(
        '/[\x00-\x1f\x7f]|\xc2[\x80-\x9f]/',
        fn(array $match): string => sprintf('\\u%04x', ord(substr($match[0], -1))),
        $one_line,
    );
    return substr($escaped, 0, 120);
}

// Check the extension's signature over text in constant time.
function is_signed(string $text, string $signature, string $bridge_token): bool
{
    return hash_equals(hash_hmac('sha256', $text, $bridge_token), $signature);
}

// Check the /next request's signed time and run id, given as "<milliseconds>.<run id>.<signature>".
function is_signed_recent_request(string $auth, string $bridge_token): bool
{
    $parts = explode('.', $auth, 3);
    if (count($parts) !== 3) {
        return false;
    } elseif (!ctype_digit($parts[0])) {
        return false;
    } elseif (abs(microtime(true) * 1000 - (int) $parts[0]) > NEXT_MAX_AGE_MS) {
        return false;
    }
    return is_signed("next\n{$parts[1]}\n{$parts[0]}", $parts[2], $bridge_token);
}

// Refuse requests addressed to any other host, so a site whose domain resolves to this machine can't read commands or plant results.
$expected_host = "127.0.0.1:{$_SERVER['SERVER_PORT']}";
if (($_SERVER['HTTP_HOST'] ?? '') !== $expected_host) {
    http_response_code(403);
    exit;
}

// Refuse the browser's preflight (OPTIONS) and never answer it with permissive Access-Control-Allow-* headers: that approval is what would let a web page send the header checked below.
// Refuse requests without the extension's header, so a web page can't take queued commands or watch for them.
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(403);
    exit;
} elseif (($_SERVER['HTTP_X_DEBUG_BRIDGE'] ?? '') !== '1') {
    http_response_code(403);
    exit;
}

$bridge_dir = getenv('BRIDGE_DIR');
if ($bridge_dir === false || $bridge_dir === '') {
    http_response_code(500);
    exit("Set BRIDGE_DIR to the queue directory.\n");
}

$bridge_token = getenv('BRIDGE_TOKEN');
if ($bridge_token === false || $bridge_token === '') {
    http_response_code(500);
    exit("Set BRIDGE_TOKEN to the token on the extension's options page.\n");
}

$run_id = getenv('BRIDGE_RUN_ID');
if ($run_id === false || $run_id === '') {
    http_response_code(500);
    exit("Set BRIDGE_RUN_ID to a random id picked fresh at each server start.\n");
}
foreach (['commands', 'sent', 'results'] as $subdir) {
    if (!is_dir("{$bridge_dir}/{$subdir}")) {
        mkdir("{$bridge_dir}/{$subdir}", 0700, true);
    }
}

// Refuse a queue directory another account can reach: whoever can drop a file into commands runs code in the armed tab.
// Log the refusal too, since the extension is the only one that sees the response.
foreach (['', '/commands', '/sent', '/results'] as $subdir) {
    $queue_dir = "{$bridge_dir}{$subdir}";
    if (fileowner($queue_dir) !== posix_geteuid()) {
        log_line("Refusing {$queue_dir}: another account owns it.");
        http_response_code(500);
        exit;
    } elseif ((fileperms($queue_dir) & 0077) !== 0) {
        log_line("Refusing {$queue_dir}: other accounts can open it; run chmod 700 on it.");
        http_response_code(500);
        exit;
    }
}

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);

// Hand out this run's id, which every /next must sign: a poll a program on the port collected while the server was down signed some other id.
if ($path === '/run-id' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    header('Content-Type: application/json');
    echo json_encode(['runId' => $run_id]);
    exit;
}

// Hand out the oldest queued command and move it aside so no other tab runs it too.
if ($path === '/next' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    // Log the refusal, since a token mismatch otherwise shows only as eval.sh timing out.
    if (!is_signed_recent_request($_SERVER['HTTP_X_DEBUG_BRIDGE_AUTH'] ?? '', $bridge_token)) {
        log_line("Refusing /next: bad or stale signature; does BRIDGE_TOKEN match the extension's options page?");
        http_response_code(403);
        exit;
    }

    // Answer a distinct status for a poll signed for an earlier run, so the extension fetches the new id instead of taking it for a token mismatch.
    $auth_run_id = explode('.', $_SERVER['HTTP_X_DEBUG_BRIDGE_AUTH'], 3)[1];
    if ($auth_run_id !== $run_id) {
        log_line('Refusing /next: signed for another server run; the extension fetches the new run id and retries.');
        http_response_code(409);
        exit;
    }

    // Hold the request until a command lands or the hold the extension asked for runs out, so a queued command goes out at once instead of at the next poll.
    $hold_ms = $_GET['holdMs'] ?? '0';
    if (!is_string($hold_ms)) {
        http_response_code(400);
        exit;
    } elseif (!ctype_digit($hold_ms)) {
        http_response_code(400);
        exit;
    }
    $hold_until = microtime(true) + min((int) $hold_ms, NEXT_MAX_HOLD_MS) / 1000;
    while (true) {
        $command_files = glob("{$bridge_dir}/commands/*.js");
        if (count($command_files) > 0) {
            break;
        } elseif (microtime(true) >= $hold_until) {
            break;
        }
        usleep(QUEUE_CHECK_US);
    }
    sort($command_files);
    if (count($command_files) === 0) {
        // Sign the poll's own time under a distinct prefix, so the extension can tell this answer from a program on the port that echoes the request back.
        $signed_at = explode('.', $_SERVER['HTTP_X_DEBUG_BRIDGE_AUTH'], 2)[0];
        header('X-Debug-Bridge-Signature: ' . hash_hmac('sha256', "idle\n{$signed_at}", $bridge_token));
        http_response_code(204);
        exit;
    }
    $command_file = $command_files[0];
    $id = basename($command_file, '.js');
    $code = file_get_contents($command_file);
    rename($command_file, "{$bridge_dir}/sent/{$id}.js");
    $preview = preview($code);
    log_line("Handed out {$id}: {$preview}");

    // Sign the hand-out time along with the command, so the extension can refuse a captured command served again later.
    $issued_at = (int) floor(microtime(true) * 1000);
    $signed_text = "command\n{$id}\n{$issued_at}\n{$code}";
    header('Content-Type: application/json');
    echo json_encode([
        'code' => $code,
        'id' => $id,
        'issuedAt' => $issued_at,
        'signature' => hash_hmac('sha256', $signed_text, $bridge_token),
    ]);
    exit;
}

// Save a result, accepting only ids that were handed out, so nothing else can plant a result file.
if ($path === '/result' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = file_get_contents('php://input');
    if (!is_signed("result\n{$body}", $_SERVER['HTTP_X_DEBUG_BRIDGE_SIGNATURE'] ?? '', $bridge_token)) {
        log_line('Refusing /result: bad signature.');
        http_response_code(403);
        exit;
    }
    $result = json_decode($body, true);
    $id = $result['id'] ?? '';
    if (preg_match('/^[A-Za-z0-9_-]+$/', $id) !== 1) {
        http_response_code(400);
        exit;
    } elseif (!file_exists("{$bridge_dir}/sent/{$id}.js")) {
        http_response_code(404);
        exit;
    }
    file_put_contents("{$bridge_dir}/results/{$id}.json", $body);
    unset($result['id']);
    $preview = preview(json_encode($result, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    log_line("Saved result {$id}: {$preview}");
    http_response_code(204);
    exit;
}

http_response_code(404);
