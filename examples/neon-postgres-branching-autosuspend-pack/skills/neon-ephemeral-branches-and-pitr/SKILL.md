---
name: neon-ephemeral-branches-and-pitr
description: Leverage Neon copy-on-write branching safely in CI with anonymized parent branches, automated PR-close branch deletion, and instant PITR recovery.
---
# Copy-on-Write Branching & Instant Recovery

## Branching & DR Workflows
- Spawn ephemeral copy-on-write Neon branches per PR in CI (`neonctl branches create`) from a **sanitized/anonymized staging branch** (never directly from raw unmasked prod PII for untrusted PRs!) to test real migrations and E2E suites in seconds.
- Always attach a GitHub Actions `pull_request: [closed]` cleanup job (and branch expiration TTL) so stale PR branches do not accumulate diverged storage pages and hit project branch limits.
- Keep `history_retention_seconds` sized to your RPO window (up to 7–30 days on paid plans) so accidental `DROP`/`DELETE` incidents recover in seconds via `neonctl branches restore` or point-in-time child branching.
