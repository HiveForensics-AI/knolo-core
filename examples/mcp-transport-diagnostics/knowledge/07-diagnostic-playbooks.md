# MCP diagnostic playbooks

Pick the playbook whose symptom matches the exact error text. Work through its steps in order and change one thing at a time.

After any fix, run the same three checks: the connection reports the expected protocol version, `tools/list` returns the expected names, and one read-only tool call succeeds. A green status icon alone is not proof.

## Playbook: Connection closed immediately

**Symptoms:** `Connection closed`, `CONNECTION_CLOSED` or `ConnectionClosedError` within a second of starting.

**Likely causes:** wrong script path; missing environment variable; rejected configuration; unsupported Node.js version.

**Diagnostic steps:**

1. Copy `command` and `args` from the client configuration and run them from `/`.
2. Read stderr. The client does not know the reason; the server printed it.
3. If it works by hand, run it again with `env -i` and only HOME and PATH.

**Corrective actions:** use absolute paths; put variables in `env`; fix the setting that stderr names.

**Verification:** the command waits silently for input when run by hand.

**Expected outcome:** the client connects and lists tools.

**Fail closed when:** the server reports an integrity or configuration error. Do not bypass the check to get a connection.

Lab: `launch-script-missing`, `launch-exits-early`, `launch-env-not-inherited`

## Playbook: Request timed out, but the process is running

**Symptoms:** `Request timed out` or `RequestTimeoutError` while connecting. The process is alive and stderr shows nothing wrong.

**Likely causes:** text without a newline on stdout; JSON printed over several lines; a server that never reads stdin; slow startup.

**Diagnostic steps:**

1. Send one `initialize` line by hand and look at the first line of stdout.
2. If it does not start with `{`, something else writes to stdout.
3. If it is only `{`, the server pretty-prints its messages.
4. If nothing appears, the server is stuck or still starting.

**Corrective actions:** move logs to stderr; write one JSON object per line; start listening before slow work.

**Verification:** the first stdout line parses as one JSON-RPC message.

**Expected outcome:** the client connects well inside its timeout.

**Fail closed when:** the timeout expires. Report it. Raising the limit does not repair broken framing.

Lab: `stdio-stdout-fragment`, `stdio-pretty-json`, `stdio-silent`

## Playbook: connected with an older protocol than expected

**Symptoms:** everything works, but the negotiated version is 2025-11-25 on a server that supports 2026-07-28. One SDK works and another times out.

**Likely causes:** the client is in legacy mode; stdout text corrupted the discovery reply, so the client fell back.

**Diagnostic steps:**

1. Print the negotiated version on the client.
2. Search the client log for messages that could not be parsed.
3. Connect with a pinned version, which turns a fallback into an error.

**Corrective actions:** enable negotiation in the client; remove stray stdout output from the server.

**Verification:** a client pinned to 2026-07-28 connects.

**Expected outcome:** both SDKs report the same version.

**Fail closed when:** your deployment requires the modern revision. Pin it, so a downgrade fails loudly.

Lab: `stdio-stdout-fragment`, `era-auto-client-modern-server`, `era-pinned-client-legacy-server`

## Playbook: Unsupported protocol version, -32022

**Symptoms:** error -32022. Over HTTP the status is 400, and the TypeScript client shows it inside `Error POSTing to endpoint`.

**Likely causes:** a legacy client on a modern-only server; a version string that does not exist.

**Diagnostic steps:**

1. Read `error.data.supported`. It lists what the server accepts.
2. Read `error.data.requested`. It shows what the client sent.
3. Check whether negotiation is enabled in the client.

**Corrective actions:** enable `auto` negotiation, or upgrade the side that is behind. Do not edit version strings by hand; the two eras also differ in message shape.

**Verification:** the negotiated version appears in the supported list.

**Expected outcome:** the client connects without a fallback error.

**Fail closed when:** the two sides share no version. There is no safe partial mode.

Lab: `era-default-client-modern-server`, `http-version-unsupported`, `http-default-client-modern-server`, `http-auto-client-modern-server`

## Playbook: HTTP 400 with HeaderMismatch, -32020

**Symptoms:** HTTP 400 and code -32020, although the JSON body looks correct.

**Likely causes:** a proxy removed `Mcp-Method` or `MCP-Protocol-Version`; hand-written code set the headers and body separately; a gateway added a fixed version header.

**Diagnostic steps:**

1. Read the message. It names the header and the body value that disagree.
2. Log request headers at the server, not at the client.
3. Send the same request directly to the server, without the proxy.

**Corrective actions:** let the SDK create the headers; allow the `Mcp-*` headers through the proxy.

**Verification:** the direct and the proxied request return the same status.

**Expected outcome:** HTTP 200.

**Fail closed when:** headers and body disagree. A server that ignores the difference lets a proxy authorise one request and run another.

Lab: `http-method-header-missing`, `http-version-header-mismatch`, `http-healthy`

## Playbook: HTTP 403, 404, 405, 406 or 415

**Symptoms:** a plain HTTP status before any MCP reply.

**Likely causes, by status:**

- 403: the `Origin` header is not allowed.
- 404 without a JSON-RPC body: wrong path. With code -32601: unknown method.
- 405: a GET or DELETE sent to a POST-only endpoint.
- 406: `Accept` lacks `application/json` or `text/event-stream`.
- 415: `Content-Type` is not `application/json`.

**Diagnostic steps:** record the method, full URL, `Origin`, `Accept` and `Content-Type`, then compare with the list. 406 and 415 are SDK behaviour, so another server may answer differently.

**Corrective actions:** correct the one item that the status names.

**Verification:** repeat the same request and see 200.

**Expected outcome:** a JSON-RPC result.

**Fail closed when:** the origin is unknown. Add the exact origin to the allow-list; never allow every origin on a local server.

Lab: `http-origin-rejected`, `http-wrong-path`, `http-get-endpoint`, `http-legacy-accept-missing`, `http-content-type-wrong`

## Playbook: the agent answers, but the tool failed

**Symptoms:** a confident answer with no citation; the log shows a tool result with `isError` true.

**Likely causes:** the integration checks only for exceptions; the error text was given to the model as if it were content.

**Diagnostic steps:**

1. Log `isError` (`is_error` in Python) for every call.
2. Call the tool with invalid arguments on purpose and watch what the application does.

**Corrective actions:** branch on the error flag before using the content; show the error code to the user.

**Verification:** the deliberate failure is reported as a failure.

**Expected outcome:** no answer is presented as sourced unless a tool call succeeded.

**Fail closed when:** retrieval fails. An unsourced answer is worse than a visible error.

Lab: `tool-handler-throws`, `tool-invalid-arguments`

## Playbook: the image stopped loading after an update

**Symptoms:** `Connection closed` at startup with `IMAGE_INVALID` on stderr, or `IMAGE_INVALID` from a call that worked before.

**Likely causes:** a rebuilt image with an old pin; an incomplete copy; an altered file.

**Diagnostic steps:**

1. Hash the file and compare it with the configured `sha256`.
2. Run `knolo verify` and compare `stateRoot`.
3. Ask the publisher which pins belong to the release.

**Corrective actions:** restore the pinned file, or install the new image together with its published pins.

**Verification:** `knolo_status` shows the expected `stateRoot`.

**Expected outcome:** search returns hits that carry that `stateRoot`.

**Fail closed when:** the pins do not come from the publisher. Never copy the digest of an unexplained file into the configuration.

Lab: `knolo-pin-mismatch`

## Playbook: search works, then returns AUDIT_UNAVAILABLE

**Symptoms:** `knolo_status` succeeds, but every `knolo_search` returns `AUDIT_UNAVAILABLE`.

**Likely causes:** the audit directory was removed or replaced by a file; permissions changed; the disk is full; a container volume is read-only.

**Diagnostic steps:**

1. Read `auditDir` from the configuration.
2. Create and delete a file there as the same user that runs the client.
3. Check free space.

**Corrective actions:** restore a writable directory. No restart is needed; the next search tries again.

**Verification:** a search returns a receipt id and a file with that name exists in the directory.

**Expected outcome:** hits and a new receipt for each search.

**Fail closed when:** the directory is not writable. No receipt means no result.

Lab: `knolo-audit-unavailable`
