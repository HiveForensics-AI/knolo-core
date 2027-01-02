# Restic & Borg Deduplicated Encrypted Backups, Append-Only Repos & Restore Checks Knowledge Pack

Ransomware-resilient backup engineering for Restic/Borg encrypted chunked repositories, append-only immutability, retention pruning, and automated restore verification.

## Included Skills
- `restic-borg-append-only-and-ransomware` - Append-Only Repositories, S3 Object Lock & Separated Prune Credentials
- `restic-borg-retention-and-consistency` - GFS Retention Policies, Separate Database Dumps & Lock Hygiene
- `restic-borg-check-and-restore-drills` - Subset Data Verification (--read-data-subset) & Automated Restore Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d32da5e354f0ff95ccfe496d2d96dadd009ef0aa105f25f8ad55d02e6a47f72e`)
- Verified `stateRoot`: `sha256-4f4837161af577cfc8da5e081cf6f143431aa4535173716b525e62734a3dd462`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/restic-borg-dedup-backup-verify-pack/build.mjs
node examples/restic-borg-dedup-backup-verify-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
