# rclone Checksum-Verified Cloud Syncs, --dry-run Guardrails & Bandwidth/TPS Throttling Knowledge Pack

Cloud data-migration runbooks for rclone checksum integrity, safe copy-vs-sync guardrails, --backup-dir protection, and API rate-limit tuning.

## Included Skills
- `rclone-copy-vs-sync-and-backup-dir` - Safe copy vs sync, Mandatory --dry-run & --backup-dir Deletion Protection
- `rclone-checksum-verification-and-crypt` - Checksum Verification (--checksum / rclone check) & Client-Side crypt Remotes
- `rclone-throttling-retries-and-multipart` - TPS/Bandwidth Throttling, Multipart Chunk Sizing & Unattended Log Auditing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 48ee91a47277f765c7961a1e5eb819d0dae5308192592b957495b2a545e0b2c9`)
- Verified `stateRoot`: `sha256-13e34eb25fb95f20dfcd8d910eb69219c9ea17b403af3bba535360280451cae6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rclone-s3-sync-checksum-bandwidth-pack/build.mjs
node examples/rclone-s3-sync-checksum-bandwidth-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
