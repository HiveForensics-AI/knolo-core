# The WebSocket opening handshake and framing (RFC 6455)

WebSocket gives one bidirectional message channel over an HTTP upgrade. This note is
an original summary of RFC 6455 sections 1, 4, and 5.

## Opening handshake

The client sends a normal HTTP/1.1 request:

```
GET /chat HTTP/1.1
Host: example.com
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13
Origin: https://example.com
```

The server answers `101 Switching Protocols` with:

```
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

`Sec-WebSocket-Accept` is base64(SHA-1(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")).
The GUID is fixed. The key is a 16-byte base64 nonce chosen by the client; it is not a
security token, it only prevents accidental non-WebSocket responses.

## Frames

```
FIN(1) RSV1-3(3) opcode(4) MASK(1) payload len(7 or 7+16 or 7+64) [mask key(4)] payload
```

Opcodes: `0x0` continuation, `0x1` text, `0x2` binary, `0x8` close, `0x9` ping, `0xA`
pong.

- **Client frames must be masked** with a 4-byte key XORed over the payload. A server
  that accepts unmasked client frames is non-compliant; a client that masks
  incorrectly is broken.
- Server frames are not masked.
- Control frames (`close`, `ping`, `pong`) must be `FIN=1` and at most 125 bytes.
- A message can be fragmented: first frame with the opcode, then continuation frames,
  final one with `FIN=1`.
- `RSV` bits must be 0 unless an extension (for example `permessage-deflate`)
  negotiated their use.

## Close

The close frame carries an optional 2-byte code and a reason (UTF-8). Code 1000 is
normal, 1001 going away, 1002 protocol error, 1006 abnormal closure (never sent on the
wire), 1007 invalid payload data, 1008 policy, 1009 too big, 1011 server error.
