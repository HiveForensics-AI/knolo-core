# HTTP/2 framing and streams (RFC 9113)

HTTP/2 replaces the text protocol with a binary framing layer that multiplexes many
requests over one TCP (or TLS) connection. This note is an original summary of RFC
9113 sections 4 and 6.

## Frames

Every frame is `length (24 bits) | type (8) | flags (8) | R (1) | stream id (31)`
followed by the payload.

| Type | Purpose |
| --- | --- |
| `DATA` (0) | Request/response body |
| `HEADERS` (1) | Header block, possibly followed by `CONTINUATION` |
| `PRIORITY` (2) | Deprecated priority hint |
| `RST_STREAM` (3) | Abort one stream |
| `SETTINGS` (4) | Connection parameters |
| `PUSH_PROMISE` (5) | Server push (deprecated) |
| `PING` (6) | Keepalive / RTT |
| `GOAWAY` (7) | Graceful shutdown |
| `WINDOW_UPDATE` (8) | Flow control credit |
| `CONTINUATION` (9) | Rest of a header block |

A frame with stream id 0 is connection-level (`SETTINGS`, `PING`, `GOAWAY`,
`WINDOW_UPDATE` for the whole connection).

## The connection preface

The client sends the 24-byte magic `PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n` followed by a
`SETTINGS` frame; the server sends its `SETTINGS` and acknowledges.

## Streams

Streams are identified by odd ids for client-initiated streams and even ids for
server push. A stream moves through `idle -> open -> half-closed -> closed`.
`RST_STREAM` closes one stream without closing the connection.

## Multiplexing

Many streams share one connection, so head-of-line blocking moves from HTTP to TCP:
one lost packet stalls all streams. HTTP/3 over QUIC exists to fix that.

## Flow control

Credit-based, per stream and per connection, with `WINDOW_UPDATE`. Only `DATA`
frames are flow controlled. A receiver that never sends `WINDOW_UPDATE` stalls the
sender; a sender that ignores the window is a protocol error.

## HPACK

Header fields are compressed with HPACK (RFC 7541): static and dynamic tables,
literal and indexed representations. The dynamic table is per connection and its
size is negotiated with `SETTINGS_HEADER_TABLE_SIZE`.
