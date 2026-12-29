# WebSocket protocol rules a peer must enforce

This note is an original summary of the requirements in RFC 6455 section 5.5 to 5.7
and the IANA registry, from a receiver's point of view.

## Receiving checks

1. `RSV` bits must be zero unless an extension defined them.
2. The opcode must be known: 0, 1, 2, 8, 9, 10. Others are a protocol error.
3. Control frames must not be fragmented (`FIN=1`) and must be <= 125 bytes.
4. A client-to-server frame must be masked; a server-to-client frame must not be.
5. A continuation frame without an open fragmented message is an error; a new data
   opcode before the previous message finished is an error.
6. Text messages must be valid UTF-8, checked on the whole message, not per frame
   (a multi-byte character can split across fragments).
7. Payload length must be checked against the remaining input before allocating.

## Sending

- Apply the mask to every client frame with a fresh random key.
- Respond to `ping` with `pong` carrying the same application data.
- Send a `close` with a valid code, then stop reading.

## Extensions

`permessage-deflate` (RFC 7692) compresses each message with DEFLATE, negotiated via
`Sec-WebSocket-Extensions`. Both sides must agree on `client_max_window_bits`,
`server_max_window_bits`, and `client_no_context_takeover`. A receiver that ignores
the negotiated context can mis-decompress across messages.

## Limits

RFC 6455 has no built-in message size limit. A host must impose one, or a peer can
send a 10 GB message one fragment at a time. The same applies to the number of
fragments and to the time a message may take.

## Subprotocols

`Sec-WebSocket-Protocol` negotiates an application protocol (for example `graphql-ws`).
The server picks one from the client's list; both sides must agree before sending
application messages.
