# systemd-nspawn & machinectl Lightweight OS Containers, User Namespaces & Ephemeral Boots Pack

Original Apache-2.0 engineering runbook covering systemd-nspawn private user namespaces, machinectl image cloning, virtual Ethernet bridges, and capability bounding.

## Included Skills
- `private-users-and-capability-drop` - Private User Namespaces & Capability Bounding in systemd-nspawn
- `veth-bridge-and-networkd-integration` - Virtual Ethernet Bridges & systemd-networkd Isolation
- `ephemeral-clones-and-btrfs-overlays` - Ephemeral Runs & Copy-on-Write Golden Image Clones

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: dd15ea4319578e7114bd1c4f70b539d4334ab24194cbf12a023436d793c6e102`)
- Verified `stateRoot`: `sha256-97c6a7838a74877e45d749205f6162207d20dbed685a0d4dd639203d7f2275d2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/systemd-nspawn-machinectl-container-isolation-pack/build.mjs
node examples/systemd-nspawn-machinectl-container-isolation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
