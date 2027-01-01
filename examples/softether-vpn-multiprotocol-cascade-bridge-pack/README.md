# SoftEther VPN Server Multi-Protocol SSL-VPN, Virtual Hub Cascade & Local Bridge Pack

Original Apache-2.0 engineering runbook covering SoftEther Virtual Hub isolation, SecureNAT vs Local Bridge performance, cascade failover, and vpncmd CLI automation.

## Included Skills
- `local-bridge-vs-securenat-performance` - Local Bridge vs SecureNAT Throughput & Loop Prevention
- `cascade-connections-and-access-lists` - Site-to-Site Cascade Connections & Hub Access Lists
- `vpncmd-automation-and-log-retention` - vpncmd Scripted Provisioning & Security Log Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e3b57e43d1194d7d7fa57551202848b9644b285297ea17985441f081f7f5144d`)
- Verified `stateRoot`: `sha256-299ce02e61b4e1a50724271e83558a921e1b13f4f2c5d97a3ccc8534e9be7ad4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/softether-vpn-multiprotocol-cascade-bridge-pack/build.mjs
node examples/softether-vpn-multiprotocol-cascade-bridge-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
