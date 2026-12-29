# 0-RTT Early Data Replay Hazards and Session Resumption

TLS 1.3 replaces TLS 1.2 session IDs/renegotiation with post-handshake `NewSessionTicket` PSKs and optional 0-RTT early data (`early_data`).

## Strict rules for enabling 0-RTT (`Early-Data: 1`)

- 0-RTT early data has NO forward secrecy against ticket-key compromise and NO built-in replay protection: an on-path attacker can capture and replay the initial flight multiple times!
- NEVER enable 0-RTT on non-idempotent routes (`POST`, `PUT`, `PATCH`, `DELETE`, auth logins, payments, state mutations).
- If enabling 0-RTT for idempotent `GET`/`HEAD` requests behind a reverse proxy, propagate `Early-Data: 1` to upstreams and return HTTP `425 Too Early` for any route that cannot safely tolerate replay.

## Resumption and Post-Handshake Authentication

- Remember TLS 1.3 forbids mid-connection renegotiation (`renegotiation_info` does not exist): applications requiring per-URL client certificates on HTTP/1.1 must use Post-Handshake Authentication (unsupported on HTTP/2 per RFC 8740 — use a dedicated mTLS hostname/port instead!).
- Rotate session ticket encryption keys (STEKs) on a short interval (hours) across all edge nodes synchronously and keep `NewSessionTicket` lifetimes strictly <= 7 days (RFC 8446 cap).
