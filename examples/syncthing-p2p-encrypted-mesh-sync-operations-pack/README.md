# Syncthing Peer-to-Peer Encrypted File Synchronization, Staggered Versioning, Untrusted Devices & Relay Hardening Pack

Original Apache-2.0 engineering runbook covering Syncthing TLS device identity pinning, send-only/receive-encrypted folders, staggered file versioning, and conflict hygiene.

## Included Skills
- `receive-encrypted-untrusted-and-folder-types` - Untrusted Receive-Encrypted Peers & Folder Directionality
- `staggered-versioning-and-sync-conflict-hygiene` - Staggered Versioning, Conflict Alerts & Backup Separation
- `private-discovery-relays-and-gui-hardening` - Private Discovery/Relay Topology & GUI/API Lockdown

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f3eb86d1b7656bee6d1db4423f2ca91c5bd5ee77b1c7abcf377dcc7e024fd8da`)
- Verified `stateRoot`: `sha256-013781c534526d0c7bdf15ed010dd7fd8c1a7f7a395c74f4c92303bf0549d49e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/syncthing-p2p-encrypted-mesh-sync-operations-pack/build.mjs
node examples/syncthing-p2p-encrypted-mesh-sync-operations-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
