# Proxmox Backup Server Content-Addressable Deduplication, Verify Jobs, Garbage Collection & Offsite Sync Knowledge Pack

Original Apache-2.0 engineering runbook covering PBS chunk-store deduplication, client-side AES-256-GCM encryption keys, scheduled verify/prune/GC windows, and pull-based offsite sync.

## Included Skills
- `client-side-encryption-and-paper-key-escrow` - Client-Side PBS Encryption & Offline Recovery Key Escrow
- `verify-prune-and-garbage-collection-sequencing` - Verify, Prune & Garbage Collection Scheduling Hygiene
- `pull-based-offsite-sync-and-ransomware-isolation` - Pull-Based Offsite Sync & Namespace Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 331dab886cdd54543add9ed8208b1e815297526da3efe57ab1f900f162463714`)
- Verified `stateRoot`: `sha256-f3bb356254c279d5c05e18f264415fa5a6997140713ac9a357776263f19d6f30`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/proxmox-backup-server-dedup-verify-prune-pack/build.mjs
node examples/proxmox-backup-server-dedup-verify-prune-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
