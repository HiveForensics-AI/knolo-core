# Forgejo Self-Hosted Git Forge, Forgejo Actions Runner Isolation & Database/LFS Backups Knowledge Pack

Original Apache-2.0 engineering runbook covering Forgejo rootless/ephemeral Actions runners, S3 LFS/packages storage, SSH/OIDC hardening, and atomic forgejo dump backups.

## Included Skills
- `ephemeral-actions-runners-and-docker-isolation` - Isolated Forgejo Actions Runners & Secret-Safe PR Policies
- `s3-lfs-packages-and-atomic-backups` - S3 Object Storage Offload & Consistent Forge Backup Drills
- `oidc-2fa-and-app-ini-hardening` - app.ini Hardening, Mandatory 2FA & Built-In Package Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bc726e48277c7ae64d4ea30a69f0a8dece120c8dccebb4d00ba2c49d8a494251`)
- Verified `stateRoot`: `sha256-410a4531620642511bbfa916783b9f0a5a6f8f7102ee62d8081a8140a2eda97c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/forgejo-selfhosted-git-actions-runners-pack/build.mjs
node examples/forgejo-selfhosted-git-actions-runners-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
