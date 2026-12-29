# HTTP/3 mapping over QUIC (RFC 9114)

HTTP/3 keeps HTTP semantics but maps requests onto QUIC streams instead of frames on
one connection. This note is an original summary of RFC 9114 and the QPACK companion
(RFC 9204).

## Streams

- One bidirectional stream per request/response.
- Unidirectional streams carry control data:
  - control stream (`0x00`): `SETTINGS`, `GOAWAY`, `MAX_PUSH_ID`
  - QPACK encoder (`0x02`) and decoder (`0x03`) streams
- Push streams (`0x01`) are deprecated along with server push.

## Frames

`DATA`, `HEADERS`, `CANCEL_PUSH`, `SETTINGS`, `PUSH_PROMISE`, `GOAWAY`,
`MAX_PUSH_ID` are multiplexed on the streams; stream-level framing replaces the
connection-level frame multiplexing of HTTP/2.

## QPACK

Header compression is adapted for out-of-order streams: a field block references
entries in a dynamic table on the encoder stream and can be blocked until they
arrive. `SETTINGS_QPACK_MAX_TABLE_CAPACITY` and `MAX_FIELD_SECTION_SIZE` bound it.
Blocked streams are a DoS vector.

## Settings and negotiation

HTTP/3 is negotiated over QUIC with the `h3` ALPN token. `SETTINGS` include
`QPACK_MAX_TABLE_CAPACITY`, `MAX_FIELD_SECTION_SIZE`, and `ENABLE_CONNECT_PROTOCOL`.

## 0-RTT

A resumed connection can send requests in 0-RTT, which the server may process before
the handshake completes. Because 0-RTT data is replayable, only idempotent requests
belong there, and a server must decide per request.

## Comparison with HTTP/2

- No TCP head-of-line blocking: a lost packet on one stream does not stall others
  (loss recovery still affects the connection's congestion window).
- Connection migration survives address changes.
- Everything is encrypted, including most header fields, which complicates middlebox
  debugging.
