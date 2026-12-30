# BorgBackup Content-Defined Deduplication, Append-Only Repo Hardening & Prune/Check Automation Knowledge Pack

Original Apache-2.0 engineering runbook covering BorgBackup repokey-blake2 encryption, SSH append-only ransomware defense, and automated prune/compact/check schedules.

## Included Skills
- `append-only-ssh-ransomware-defense` - Append-Only SSH Repositories & Ransomware Isolation
- `repokey-encryption-and-key-escrow` - Authenticated Encryption & Offline Key Escrow Verification
- `prune-compact-and-verify-data-drills` - Prune/Compact Space Reclamation & Cryptographic Check Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8f9f3572cdea79fd0a8a938691b7ba5366acf4093be0ce555a0699cf604fa063`)
- Verified `stateRoot`: `sha256-c6fe01fe68ef272d98c443dc7dbcd0256dbda434837722e136a526449c3e7041`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/borgbackup-dedup-encrypted-backup-pack/build.mjs
node examples/borgbackup-dedup-encrypted-backup-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
