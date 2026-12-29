# WebSocket security

WebSockets are not subject to the same-origin policy the way `fetch` is, which creates
a specific class of bugs. This note is an original summary of RFC 6455 section 10 and
the known attack patterns.

## Cross-site WebSocket hijacking

The browser sends cookies with the opening handshake, and there is no CORS preflight.
A malicious page can therefore open a WebSocket to your server as the logged-in user
and read the responses. Mitigations:

- Check the `Origin` header on the server against an allowlist. Do not rely on it
  being absent: non-browser clients can set anything, and browsers always send it.
- Authenticate with a token in the subprotocol or a first message, not only cookies.
- Use `SameSite` cookies, which help only if the handshake is treated as a
  cross-site request.

## Handshake issues

- A proxy that forwards `Upgrade` from an untrusted client enables protocol confusion (h2c smuggling, WebSocket-over-HTTP/2).
- `Sec-WebSocket-Key` is not a secret and is not authentication.
- A server that echoes arbitrary headers from the handshake can be manipulated.

## Denial of service

- No built-in message size limit: cap total message size, fragment count, and duration.
- Compression (`permessage-deflate`) can expand small messages hugely: cap decompressed size.
- Slowloris-style partial frames: enforce read timeouts.
- Many connections: cap per IP and per principal.

## Compression side channels

Compressing attacker-controlled data together with secrets leaks the secrets
(BREACH-style). If the connection carries both, disable context takeover or
compression.

## Transport

`ws://` is plaintext. Use `wss://` (TLS) for anything real, and validate the certificate
like any HTTPS client. Mixed content rules still apply in browsers.

## Authentication and authorization

Authenticate on connect, and re-check authorization for each message: a connection opened before a permission change must not keep its old rights. Session expiry applies to the socket too.
