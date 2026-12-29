# SSH authentication and connection (RFC 4252, 4251)

This note is an original summary of the user authentication and connection layers.

## Service and authentication

After the transport is up, the client requests `ssh-userauth` and sends
`SSH_MSG_USERAUTH_REQUEST`:

```
string user
string service ("ssh-connection")
string method ("none" | "publickey" | "password" | "keyboard-interactive" | ...)
```

The server replies `SSH_MSG_USERAUTH_SUCCESS`, `FAILURE` (with a list of methods it
will accept), or `BANNER`.

## publickey method

```
boolean has_signature
string  public key algorithm name
string  public key blob
[string signature]
```

The client first probes with `has_signature = false`; the server answers
`SSH_MSG_USERAUTH_PK_OK` if the key is acceptable. Then the real request signs:

```
string session_id
byte   SSH_MSG_USERAUTH_REQUEST
... the same fields ...
```

so the signature covers the session id, which binds it to this connection.

## password / keyboard-interactive

`password` sends a boolean and the password inside the encrypted channel.
`keyboard-interactive` (RFC 4256) allows one-time codes and prompts; it is what
`PAM` usually maps to.

## Connection protocol

After authentication the client opens channels:

```
SSH_MSG_CHANNEL_OPEN "session" sender_channel window_size max_packet
```

Then `CHANNEL_REQUEST` with a request type: `pty-req`, `env`, `shell`, `exec`,
`subsystem` (`sftp`), `x11-req`, `agent forwarding` (`auth-agent-req@openssh.com`).
Data flows in `CHANNEL_DATA` frames with per-channel flow-control windows.

## Flow control

Each channel has a window that the receiver refills with
`SSH_MSG_CHANNEL_WINDOW_ADJUST`. A receiver that never adjusts stalls the sender; a
sender that ignores the window overflows the peer.

## Global requests and tcpip forwarding

`direct-tcpip` and `forwarded-tcpip` channels implement local and remote port
forwarding. `tcpip-forward` is a global request.
