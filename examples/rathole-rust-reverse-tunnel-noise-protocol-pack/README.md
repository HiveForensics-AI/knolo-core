# rathole Rust Reverse Proxy Tunnel, Noise Protocol XX/NK Encryption, Hot-Reload TOML & Low-Memory Edge Operations Pack

Original Apache-2.0 engineering runbook covering rathole Noise/TLS transport security, per-service token isolation, systemd watchdog deployment, and TCP/UDP keepalive tuning.

## Included Skills
- `noise-protocol-and-per-service-tokens` - Noise Protocol Transport Encryption & Per-Service Tokens
- `heartbeat-keepalives-and-hot-reload-config` - NAT Keepalive Tuning & Zero-Downtime TOML Hot-Reload
- `systemd-sandboxing-and-least-privilege-binds` - Unprivileged systemd Sandboxing & Loopback Bind Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fb0ff83ac8c6e0171de3a532497ea2f7a42abee8b99d667c5ac02344e495c63e`)
- Verified `stateRoot`: `sha256-732a6a6847710372aec47d695b74fa34a3372d6f354554e4122d714a8e3533ae`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rathole-rust-reverse-tunnel-noise-protocol-pack/build.mjs
node examples/rathole-rust-reverse-tunnel-noise-protocol-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
