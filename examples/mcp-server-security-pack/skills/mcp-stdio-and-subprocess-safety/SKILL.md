# MCP Stdio Transport and Subprocess Safety

## Hazard

Local Model Context Protocol (MCP) servers commonly run over stdio (`stdin`/`stdout`) as child processes of an IDE or agent host. Writing logs or debug banners to `stdout` corrupts JSON-RPC message framing and crashes clients, while spawning subprocesses through a shell (`shell: true` or `cmd.exe /c`) turns tool arguments or file paths into arbitrary command execution.

## Checklist

1. Reserve `stdout` strictly for newline-delimited JSON-RPC frames. Route all diagnostics, warnings, and startup logs exclusively to `stderr` (`console.error` / `process.stderr.write`).
2. Enforce maximum message frame sizes before `JSON.parse` and reject invalid UTF-8 bytes with a fatal decoder (`new TextDecoder('utf-8', { fatal: true })`) so malformed frames fail closed instead of exhausting memory.
3. Never spawn helper binaries with `shell: true` when passing model-supplied arguments. Use `execFile` / `spawn` with an explicit argument array, and on Windows reject or escape shell metacharacters (`&`, `|`, `<`, `>`, `^`, `%`, `"`, `\r`, `\n`) when invoking `.cmd`/`.bat` shims.
4. Strip ambient secrets from child process environments: construct an explicit minimal `env` allowlist instead of forwarding `{ ...process.env }`, which exposes unrelated API tokens, SSH agent sockets, and cloud credentials.
5. Handle `stdin` EOF and `SIGTERM`/`SIGINT` cleanly so orphaned MCP servers do not linger after the host exits.
