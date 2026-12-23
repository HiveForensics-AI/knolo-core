# TLS 1.3 Middlebox Compatibility and Downgrade Protection

TLS 1.3 disguises its wire framing to survive ossified enterprise middleboxes while cryptographically preventing silent downgrade attacks to TLS 1.2 or 1.1.

## Wire quirks that confuse engineers reading packet captures

- `legacy_version` in both `ClientHello` and `ServerHello` is ALWAYS `0x0303` (TLS 1.2); actual TLS 1.3 negotiation happens inside the `supported_versions` extension (`0x0304`)!
- Clients send a non-empty `legacy_session_id` and both peers may send dummy `ChangeCipherSpec` records for middlebox compatibility (RFC 8446 Appendix D.4) — seeing `ChangeCipherSpec` on the wire does NOT mean the connection fell back to TLS 1.2.

## Built-in downgrade sentinel (`illegal_parameter (47)`)

- When a TLS 1.3-capable server negotiates TLS 1.2 (or <= 1.1), RFC 8446 requires placing an 8-byte sentinel (`444f574e47524401` for TLS 1.2, `...00` for <= 1.1) in the last 8 bytes of `ServerHello.random`.
- If a TLS 1.3-capable client observes that sentinel while negotiating TLS 1.2, it MUST abort with `illegal_parameter (47)` — if an enterprise TLS proxy strips `supported_versions` without re-signing `ServerHello.random`, modern clients reject the connection as a downgrade attack.
