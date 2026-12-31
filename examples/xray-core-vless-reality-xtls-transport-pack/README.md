# Xray-core VLESS/XTLS-Reality Encrypted Transport, Routing Rules, Fallback Web Servers & Key Rotation Pack

Original Apache-2.0 engineering runbook covering Xray-core X25519 Reality handshakes, strict inbound/outbound routing rules, loopback API isolation, and systemd/TLS hygiene.

## Included Skills
- `reality-x25519-keys-and-shortid-hygiene` - Reality X25519 Key Hygiene & Per-Client Identity Scoping
- `routing-blocks-and-private-ip-ssrf-defense` - Outbound Private-IP Blocking & Protocol Sniffing Rules
- `bbr-congestion-and-zero-downtime-reloads` - TCP BBR Tuning, Preflight Testing & systemd Sandboxing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 52353cf6ee86a95fc2c35c3fab9d061de2e7b3e93e9eb8ba459fe01e208d7ff5`)
- Verified `stateRoot`: `sha256-1d103fbf88d4636c2d62af60d726281f36d9625eea4781e651cc2557e6c249e8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/xray-core-vless-reality-xtls-transport-pack/build.mjs
node examples/xray-core-vless-reality-xtls-transport-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
