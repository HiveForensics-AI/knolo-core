---
name: aead-2022-ciphers-and-clock-sync
description: Migrate off legacy AEAD-2017 ciphers to 2022-blake3-aes-256-gcm or 2022-blake3-chacha20-poly1305.
---
# AEAD-2022 Ciphers & Strict Replay Protection

## Operational Guidance
- Generate full-entropy base64 keys with openssl rand -base64 32 for 2022-blake3-aes-256-gcm in shadowsocks-rust and enforce NTP/Chrony sync within 30 seconds for timestamp replay checks.
- Use multi-user identity keys (iPSK:uPSK) so per-user access can be revoked cleanly without rotating the master server PSK.
