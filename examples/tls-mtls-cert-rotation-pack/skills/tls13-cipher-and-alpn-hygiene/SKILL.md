---
name: tls13-cipher-and-alpn-hygiene
description: Configure modern TLS 1.3/1.2 minimums, forward secrecy, ALPN negotiation, and session resumption safely.
---

# TLS 1.3 Cipher, Protocol, and ALPN Hygiene

## Protocol Minimums

- Set minimum protocol version to **TLS 1.2** (`TLSv1.2`) and prefer **TLS 1.3** (`TLSv1.3`). Disable SSLv3, TLS 1.0, and TLS 1.1 unconditionally.
- For TLS 1.2 fallbacks, restrict cipher suites to AEAD with ephemeral key exchange (ECDHE + AES-GCM or ChaCha20-Poly1305) to guarantee forward secrecy. Remove static RSA key exchange, CBC suites, RC4, and 3DES.
- For TLS 1.3, keep the standard AEAD suites (`TLS_AES_256_GCM_SHA384`, `TLS_CHACHA20_POLY1305_SHA256`, `TLS_AES_128_GCM_SHA256`) and prefer `X25519` or `P-256` key share groups.

## ALPN and SNI

- Configure ALPN explicitly (`h2`, `http/1.1`) on both listeners and reverse proxies so HTTP/2 negotiation does not silently downgrade to HTTP/1.1.
- Reject or route unknown SNI hostnames deterministically instead of falling back to an unrelated tenant certificate.

## Session Resumption and 0-RTT

- Rotate TLS session ticket encryption keys (STEK) periodically (every 6-24 hours) so forward secrecy is not undermined by long-lived ticket keys.
- Disable TLS 1.3 **0-RTT early data** on state-changing endpoints (`POST`, `PUT`, `DELETE`, auth handshakes) because 0-RTT is replayable by an active network observer.
