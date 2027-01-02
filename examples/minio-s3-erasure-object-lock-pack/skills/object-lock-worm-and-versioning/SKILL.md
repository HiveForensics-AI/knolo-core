# S3 Object Lock (WORM), Retention & Versioning Safety

## Immutable Backup & Audit Protection
- Enable Bucket Versioning and Object Lock at bucket creation time; S3 Object Lock cannot be toggled onto a non-versioned bucket retroactively without recreating or migrating.
- Distinguish **Governance Mode** (privileged users with `s3:BypassGovernanceRetention` can shorten retention) from **Compliance Mode** (no user, including root, can delete or shorten retention before `RetainUntilDate`).
- Combine Object Lock with strict IAM least privilege: deny `s3:DeleteObjectVersion` and `s3:PutLifecycleConfiguration` on backup writer credentials so compromised application keys cannot wipe immutable snapshots.\n