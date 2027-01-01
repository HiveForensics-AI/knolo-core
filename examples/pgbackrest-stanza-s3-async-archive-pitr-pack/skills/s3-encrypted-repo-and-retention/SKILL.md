---
name: s3-encrypted-repo-and-retention
description: Protect PostgreSQL backups at rest with deterministic weekly full + daily diff/incr schedules.
---
# AES-256 Encrypted Multi-Repo S3 & Retention Policies

## Operational Guidance
- Configure repo1-type=s3, repo1-cipher-type=aes-256-cbc (high-entropy key stored off-host), compress-type=zst, and explicit repo1-retention-full / repo1-retention-diff policies.
- Run backup-standby=y against a streaming replica when offloading read I/O from latency-sensitive primaries while keeping final checkpoint coordination on primary.
