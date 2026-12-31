# tinc Decentralized Mesh VPN, Ed25519 Host Keys, Switch/Router Modes, PMTU Discovery & Firewall Hardening Pack

Original Apache-2.0 engineering runbook covering tinc 1.1 Ed25519 mesh peering, explicit router-mode subnets, tinc-up/tinc-down automation, and StrictSubnets isolation.

## Included Skills
- `router-mode-strict-subnets-and-ed25519` - tinc 1.1 Ed25519 Keys, Router Mode & StrictSubnets Defense
- `redundant-connectto-and-pmtu-stability` - Multi-Hub ConnectTo Resilience & PMTU/MSS Stability
- `host-file-distribution-and-clean-revocation` - Automated Host-Key Distribution & Immediate Revocation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 568a4faafd3b32eb0b99ecf3b232ba44a8f4270c6884c4359ec771739ef7297f`)
- Verified `stateRoot`: `sha256-9256087840f1ddff8408c4154387b67ba8cae45bf0ed3052eb3501b26ef9e9a5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/tinc-mesh-vpn-ed25519-dynamic-routing-pack/build.mjs
node examples/tinc-mesh-vpn-ed25519-dynamic-routing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
