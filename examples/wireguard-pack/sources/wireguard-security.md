# WireGuard security notes

This note is an original summary of WireGuard's security properties and the
operational mistakes around them.

## What it gives you

- Forward secrecy from the ephemeral handshake keys (rekey every ~2 minutes).
- Identity hiding: the responder's static key is encrypted in the initiation.
- DoS resistance via the cookie mechanism under load.
- Minimal attack surface: no options, no negotiation, a fixed cipher suite.
- Silent by default: it does not respond to unauthenticated packets.

## What it does not give you

- **Traffic analysis resistance**: packet sizes and timing are visible.
- **Anonymity**: the endpoint sees your source IP.
- **Post-quantum security**: Curve25519 is not PQ-resistant; hybrid PQ handshakes are
  a separate, evolving effort.
- **Application security**: it tunnels packets, not trust.

## Key management

- Generate keys with `wg genkey | tee private | wg pubkey > public`, and keep the
  private key 0600, out of git, out of images.
- Rotate a peer key by removing the peer and adding it with the new key; there is no
  in-band rotation.
- `PresharedKey` protects against a future break of the key exchange and against a
  compromised static key to some degree; distribute it out of band.

## Common mistakes

- Sharing one private key across many clients (it defeats identity and allowed IPs).
- `AllowedIPs = 0.0.0.0/0` on the *server* for a peer: that peer can source any address.
- Leaving `DNS` unset on the client: DNS leaks outside the tunnel.
- No kill switch: traffic escapes when the tunnel drops.
- `PersistentKeepalive` too low (battery) or 0 behind NAT (tunnel dies).
- Wrong MTU: works for ping, hangs for TLS.
- Copying a config with comments that contain secrets, or a QR code in a screenshot.

## Server-side hardening

- Only one UDP port exposed; do not add a management port to the same host without
  firewalling it.
- Rate-limit and monitor handshake floods; the cookie mechanism helps but the
  responder still does work for valid MAC1.
- Keep the kernel up to date: WireGuard has had fragmentation and DoS fixes.
- Log handshake failures at the index level, not by logging keys or payloads.
