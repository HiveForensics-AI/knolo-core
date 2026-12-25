# Node.js MCP integration

These notes describe version 2 of the official TypeScript SDK, checked with 2.3.1. Version 2 is split into `@modelcontextprotocol/client` and `@modelcontextprotocol/server`. Version 1 was the single package `@modelcontextprotocol/sdk`. Imports from one do not work with the other.

`Cannot find package` or `ERR_PACKAGE_PATH_NOT_EXPORTED` at startup can mean the code was written for the other major version. Compare its imports with the packages that are installed.

Source: https://ts.sdk.modelcontextprotocol.io/v2/

## Node.js: start a stdio server and connect

```js
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ['/absolute/server.mjs'],
  env: { MY_SETTING: 'value' },
  stderr: 'pipe',
});
transport.stderr.on('data', (chunk) => process.stderr.write(chunk));

const client = new Client(
  { name: 'my-client', version: '1.0.0' },
  { versionNegotiation: { mode: 'auto' } }
);
await client.connect(transport, { timeout: 20000 });
console.log(client.getNegotiatedProtocolVersion());
await client.close();
```

`process.execPath` reuses the running Node.js binary and avoids a PATH lookup. Attach the stderr listener before `connect`, or early startup errors are lost.

## Node.js: the default client only speaks the legacy era

In TypeScript SDK 2.3.1 a client created without `versionNegotiation` behaves as mode `legacy`: it sends `initialize` and never tries 2026-07-28. Against a server that only supports 2026-07-28 it fails with -32022, `Unsupported protocol version: 2025-11-25`.

- `auto` probes with `server/discover` and falls back to `initialize`. Use it for servers you do not control.
- `{ pin: '2026-07-28' }` requires that revision and never falls back. Use it when a downgrade must be an error. A legacy server then fails with `ERA_NEGOTIATION_FAILED`.

The Python client probes by default, so the same server can work from Python and fail from Node.js.

Lab: `era-default-client-modern-server`, `era-auto-client-modern-server`, `era-auto-client-legacy-server`, `era-pinned-client-legacy-server`

## Node.js: which stdout output breaks a server

`console.log` writes to stdout, which belongs to the protocol. Use `console.error` for every log line in a stdio server, and check dependencies that print banners or progress.

The damage depends on the shape of the output:

- A complete line of non-JSON text is skipped by the TypeScript client 2.3.1. The connection works. The specification still forbids it, and another client may reject it.
- Text with no trailing newline is glued to the next JSON-RPC message. That message is lost and the client waits until `Request timed out`.

So "it works with my client" does not prove that stdout is clean. Check the bytes.

Lab: `stdio-stdout-line`, `stdio-stdout-fragment`

## Node.js: check what a stdio server really prints

Send one request by hand and look at the first line of stdout:

```bash
REQUEST='{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"probe","version":"1.0.0"}}}'
(printf '%s\n' "$REQUEST"; sleep 2) | node /absolute/server.mjs 2>/dev/null | head -n 1
```

The line must start with `{` and be a complete JSON object. The `sleep` keeps stdin open; a server may stop without answering once stdin closes. Hiding stderr makes sure that only protocol output is shown.

A JSON-RPC error with code -32022 is a healthy answer here: the framing works and the server only supports a newer revision.

## Node.js: process lifecycle and orphaned servers

The client owns the child process. Call `client.close()` in a `finally` block so an exception does not leave a server running.

A server should exit when stdin ends. Open timers, sockets and database pools keep Node.js alive after that, so close them in the same handler.

Wrappers add a layer. With `npx` or a shell script the client's child is the wrapper, and a signal sent to it may not reach the server. If servers accumulate, launch the script with `node` directly.

If a request never settles, the server may be alive but stuck. `Request timed out` with a running process means "no answer", not "crashed".

Lab: `stdio-silent`, `tool-timeout`

## Node.js: dependency installation problems

`npx -y package@version` downloads on first use. A cold cache, a proxy or an offline machine can turn that into a connection timeout. Install the package beforehand and launch its script with an absolute path when startup must be predictable or offline.

Pin the exact version. An unpinned command can change behaviour between two restarts with no change on your side.

Check `node --version` using the same absolute path the client uses. A desktop application can find an older Node.js than your terminal does, and a server's `engines` field states what it needs.
