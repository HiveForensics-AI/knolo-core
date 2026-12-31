# ZeroTier Software-Defined Overlay Networking, Flow Rules ACLs, Private Moons & Bridging Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering ZeroTier L2/L3 Flow Rules micro-segmentation, self-hosted controller/moon relays, MTU/NAT traversal, and identity backup.

## Included Skills
- `flow-rules-microsegmentation-and-tags` - ZeroTier Flow Rules Micro-Segmentation & Member Tags
- `private-moons-and-direct-p2p-nat-traversal` - Self-Hosted Moons, UDP 9993 Direct Paths & MTU Alignment
- `identity-backup-and-managed-route-hygiene` - Node Identity Protection & Non-Overlapping Managed Routes

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0311ba464980cf53e37ab8f974614dde929b44867acf4ed0f07995cfd132cad3`)
- Verified `stateRoot`: `sha256-7c527b33a14cbb4e6cf4c6a5bc36cd81b475cd6d933f40d46b7b9b9a57fb2220`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/zerotier-software-defined-overlay-flow-rules-pack/build.mjs
node examples/zerotier-software-defined-overlay-flow-rules-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
