# NetBird WireGuard Peer-to-Peer Mesh, Access Control Groups & Exit-Node Routing Knowledge Pack

Original Apache-2.0 engineering runbook covering NetBird peer group ACLs, posture checks, redundant network routing peers, and self-hosted management/relay resilience.

## Included Skills
- `group-acl-policies-and-posture-checks` - NetBird Zero-Trust Group Policies & Device Posture Checks
- `ha-network-routers-and-split-dns` - High-Availability Subnet Routers & Scoped Split DNS
- `self-hosted-signal-relay-and-setup-keys` - Self-Hosted Relay Resilience & Scoped Setup Key Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1518542350aee178704ac26af73057987aa232796cb9ee32d8136969dc5bd2be`)
- Verified `stateRoot`: `sha256-c33ff9d19379e31c28d22864436360be7b3d6cb35cd7176b994a9085125ce3d4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/netbird-wireguard-zero-trust-mesh-pack/build.mjs
node examples/netbird-wireguard-zero-trust-mesh-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
