# MCP transport fundamentals

MCP messages are JSON-RPC 2.0 objects. The transport only decides how those objects travel. Most "MCP is broken" reports are transport reports: the process never started, the bytes were framed wrongly, or the two sides speak different protocol revisions.

Identify the failing layer before changing anything:

1. Launch: did the process start, or did the socket open?
2. Framing: is every message readable on its own?
3. Era: do both sides share a protocol revision?
4. Call: did one tool fail while the connection stayed healthy?

A "Lab" line in this pack names a case in `lab/cases.mjs` that reproduces the symptom. Results were recorded with the MCP TypeScript SDK 2.3.1 and the Python SDK 2.4.1. Other SDK versions may word errors differently.

## Choosing stdio or Streamable HTTP

Use stdio when the client can start the server on the same machine and one client owns it. The client launches a child process and writes to its stdin. No port is opened, so there is no listener to secure and no address to configure.

Use Streamable HTTP when several clients share one server, when the server runs on another host, or when it must outlive its clients. The server exposes one endpoint path that accepts POST. It needs Origin validation, authentication, and a loopback bind when it is local.

Do not add HTTP only to make a local server easier to reach. That trades a private pipe for a network listener.

Sources: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio and https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http

## How stdio framing works

Each stdio message is one line of UTF-8 JSON ending in a newline. A message must not contain a raw newline. There is no Content-Length header; that belongs to the Language Server Protocol.

The server writes only MCP messages to stdout. Logs go to stderr. Output on stderr does not by itself mean failure, so a client should not treat it as an error.

To stop a server, the client closes stdin, waits, and then terminates the process if it is still running. A server should exit when stdin closes.

Pretty-printed JSON breaks framing even though it is valid JSON. The client sees many unreadable lines and no reply, so the request times out.

Lab: `stdio-healthy`, `stdio-pretty-json`

Source: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio

## Protocol eras: initialize versus server/discover

Two generations of MCP are in use, and mixing them causes failures that look like transport faults.

Legacy era, revisions up to 2025-11-25: the client sends `initialize`, the server answers, and the client sends `notifications/initialized`. HTTP servers may issue an `Mcp-Session-Id`.

Modern era, revision 2026-07-28: there is no handshake and no protocol session. Every request carries its protocol version and client capabilities in `_meta`. A client may call `server/discover` first to learn which revisions the server supports.

A server can support both. A client that supports both probes with `server/discover` and falls back to `initialize` when the answer is not a recognised modern reply.

Sources: https://modelcontextprotocol.io/specification/versioning and https://modelcontextprotocol.io/specification/2026-07-28/changelog

## Transport mismatch: HTTP client, stdio server

A stdio server opens no port. An HTTP client pointed at one gets connection refused. In Node.js the visible message is only `fetch failed`; the useful part, `ECONNREFUSED`, is in `error.cause`.

The reverse mistake is giving a stdio client a URL as its command. The operating system looks for a program with that name and reports ENOENT.

Check the server's own documentation for the transport it speaks. `@knolo/mcp` speaks stdio only.

Lab: `http-refused`, `launch-command-missing`

## Old HTTP+SSE endpoints

The HTTP+SSE transport from revision 2024-11-05 used a GET stream and a separate POST address. It is deprecated. Streamable HTTP replaced it with one endpoint.

If a guide mentions an `/sse` URL, it predates Streamable HTTP. A GET to a Streamable HTTP endpoint that has no legacy stream returns 405 Method Not Allowed. That status means "wrong method", not "server down".

Lab: `http-get-endpoint`

Source: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
