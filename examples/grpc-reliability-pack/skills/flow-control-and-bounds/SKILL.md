# gRPC Flow Control and Message Size Bounds

## Hazard

Unbounded message limits or ignored HTTP/2 flow control allow a single oversized request or slow consumer to exhaust server heap memory. In bidirectional and server-streaming RPCs, pushing frames into an unbounded in-memory queue without awaiting write readiness defeats HTTP/2 window backpressure and crashes the process under slow clients.

## Checklist

1. Configure explicit symmetric `max_receive_message_length` and `max_send_message_length` bounds on both clients and servers (for example `4 MiB` default) rather than setting `-1` (unlimited).
2. Cap HTTP/2 metadata header list size (`max_metadata_size` / `MAX_HEADER_LIST_SIZE`) and reject large payloads placed in headers; move bulk data into message bodies or chunked streams.
3. Honor stream backpressure in server-streaming and bidi handlers: await write completion or check write-buffer readiness before producing the next message instead of buffering unbounded slices in memory.
4. Split large blobs into fixed-size streaming chunks (for example `64 KiB` to `256 KiB` per message) with an explicit digest in the final frame so partial transfers fail closed.
5. Enforce per-stream and per-connection concurrent stream caps (`max_concurrent_streams`) to bound memory per peer.
