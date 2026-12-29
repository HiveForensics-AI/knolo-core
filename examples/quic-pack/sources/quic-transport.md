# QUIC transport basics (RFC 9000)

QUIC is a UDP-based, encrypted, multiplexed transport. It moves reliability, ordering,
and congestion control into user space and encrypts most of the packet metadata. This
note is an original summary of RFC 9000.

## Connections and packets

A connection starts with an `Initial` packet containing a TLS 1.3 handshake (RFC 9001).
Packet types: `Initial`, `0-RTT`, `Handshake`, `Retry`, `1-RTT` (short header).
Each packet has a header protected by header protection and a payload encrypted with
AEAD keys derived from the TLS handshake.

## Connection IDs

A connection is identified by connection IDs (CIDs), not the 4-tuple. This lets a
connection survive NAT rebinding and IP migration. The peer chooses CIDs for the
other side; a receiver can retire old ones.

## Streams

Streams are lightweight, independent byte streams: bidirectional or unidirectional,
identified by a stream id whose low bits encode the type and initiator. Per-stream
and connection-level flow control use `MAX_STREAM_DATA` / `MAX_DATA` frames. A stream
can be reset with `RESET_STREAM` without closing the connection, avoiding HTTP/2's
head-of-line blocking.

## Frames and loss recovery

Frames (`STREAM`, `ACK`, `CRYPTO`, `MAX_DATA`, `PING`, `CONNECTION_CLOSE`, ...) are
carried in packets. Loss detection uses packet numbers and ACK ranges with a
probe timeout and a congestion controller (NewReno or CUBIC).

## Version negotiation

The long header carries a version. A server that does not support it sends a
`Version Negotiation` packet. QUIC v1 is `0x00000001`; v2 is a later revision.

## Handshake properties

- 1-RTT for a new connection after the Initial/Handshake exchange.
- 0-RTT resumption data can be replayed by an attacker: it must be idempotent.
- The TLS handshake authenticates the server; a client certificate is optional.
