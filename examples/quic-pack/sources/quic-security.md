# QUIC and HTTP/3 security considerations

This note is an original summary of the security sections of RFC 9000 and RFC 9114,
and of the operational issues that follow from an encrypted transport.

## Amplification

A spoofed source address can make a server send a large `Initial` response to a victim.
QUIC limits a server to 3x the bytes received until the client's address is validated
(a `Retry` packet or a completed handshake). A server that answers an unvalidated
`Initial` with a full response is an amplifier.

## 0-RTT replay

0-RTT data is encrypted with keys an attacker who captured it can replay. The server
must treat it as replayable: only idempotent, side-effect-free requests, or an
anti-replay token at the application layer.

## Stateless reset

A server that loses state can send a `Stateless Reset` to close a connection. The
reset token must be unpredictable, or an attacker can kill connections.

## Connection migration

Migration is authenticated by path validation, but an on-path attacker can still
observe or drop packets. The connection ID must not link a connection to a user
(privacy consideration).

## Privacy

The long header is visible, including version and CIDs, but the SNI is in the TLS
`ClientHello`, which is inside the Initial packet (encrypted with a fixed key!). QUIC
Initial keys are derived from a public salt, so a passive observer can decrypt
`Initial` packets, which is why Encrypted Client Hello (ECH) exists at the TLS layer.

## Version negotiation and downgrade

An attacker can strip or alter version negotiation. The TLS handshake transcript
binds the negotiated version's transport parameters, so downgrade is detectable if the
client checks the parameters.

## Operational DoS

- Empty or tiny `Initial` floods: rate-limit per source and use `Retry`.
- Stream counts: `MAX_STREAMS` must be bounded.
- QPACK blocked streams: bound the field section size.
- The server must time out handshakes and idle connections.

## Middleboxes

Because QUIC is UDP and encrypted, some networks block or throttle it. A host should
fall back to HTTP/2 over TCP rather than assume QUIC is available.
