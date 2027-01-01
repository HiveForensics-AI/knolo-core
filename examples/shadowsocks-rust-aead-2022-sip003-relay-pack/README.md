# shadowsocks-rust AEAD-2022 Ciphers, Replay Protection, SIP003 Plugins & UDP Relay Pack

Original Apache-2.0 engineering runbook covering shadowsocks-rust 2022-blake3 ciphers, multi-user PSK identity, TCP Fast Open/UDP timeouts, and systemd hardening.

## Included Skills
- `aead-2022-ciphers-and-clock-sync` - AEAD-2022 Ciphers & Strict Replay Protection
- `udp-relay-and-acl-ssrf-protection` - TCP/UDP Dual Mode & Outbound SSRF ACL Blocking
- `systemd-sandboxing-and-nofile-tuning` - systemd Sandboxing & File Descriptor Limits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 076f1982b35eb7491b1e113ee4e69819c4eabd9a547cd84a0910937ab31fd264`)
- Verified `stateRoot`: `sha256-b5237e855061feae5a84acce94be7e8e90832770f9e8f92e114783c6f5a9fdff`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/shadowsocks-rust-aead-2022-sip003-relay-pack/build.mjs
node examples/shadowsocks-rust-aead-2022-sip003-relay-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
