# The WireGuard protocol

WireGuard is a VPN protocol built from a small set of modern primitives: Noise
handshakes over UDP, ChaCha20-Poly1305, Curve25519, BLAKE2s, and SipHash. This note is
an original summary of the protocol design (wireguard.com/protocol).

## Noise handshake

WireGuard uses `Noise_IKpsk2_25519_ChaChaPoly_BLAKE2s`:

- **I**: the initiator's static key is known to the responder (a peer is configured).
- **K**: the responder's static key is known to the initiator.
- **psk2**: an optional pre-shared key is mixed into the second message.
- **2**: two messages to complete the handshake.

Messages:

1. Initiator → responder: `MessageInitiation` with sender index, ephemeral key,
   encrypted static key, encrypted timestamp, MAC1 (keyed by the responder's public
   key hash), MAC2 (cookie, only when under load).
2. Responder → initiator: `MessageResponse` with sender index, receiver index,
   ephemeral key, encrypted nothing, encrypted empty, MAC1.
3. Transport messages: `MessageTransport` with receiver index, counter, encrypted
   payload.

After the handshake each side derives two transport keys (one per direction), and the
handshake is re-run every ~2 minutes or after a data limit to give forward secrecy.

## Timers

- Rekey after `REKEY_AFTER_TIME` (120 s) or `REKEY_AFTER_MESSAGES`.
- Zero the keys after `REJECT_AFTER_TIME` (180 s) if no rekey.
- Keepalive every 10 s when no traffic (persistent-keepalive).

## Cookie reply

Under load, a responder may answer with `MessageCookieReply` containing a cookie
derived from the sender's IP with SipHash-2-4, and the initiator must include it in
MAC2. This stops spoofed-source floods from costing CPU.

## Index routing

Each handshake allocates a 32-bit sender index; the peer echoes it as the receiver
index. The kernel routes incoming packets by that index, not by IP, which is what makes
seamless roaming possible.
