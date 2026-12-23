# Stale Lock Triage and State Corruption Recovery

Running `force-unlock` blindly while another CI job is mid-apply is the fastest way to produce split-brain cloud resources and corrupted state lineage.

## Mandatory pre-checks before `force-unlock`

1. Read the lock metadata printed in the error (`Lock Info: ID`, `Who`, `Created`, `Operation`, `Path`).
2. Confirm in your CI/CD system (GitHub Actions, GitLab CI, Atlantis, Spacelift) and with the named operator (`Who`) that the process holding the lock is genuinely dead and NOT still polling a slow cloud API (such as RDS provisioning or EKS node-group updates).
3. Run `terraform force-unlock <LOCK_ID>` ONLY after confirming zero active writers — NEVER pass `-lock=false` to bypass an active lock during `apply`!

## Recovering from bad state writes

- Because the remote bucket has object versioning enabled, inspect recent versions, download the last known-good version, verify its `serial` and `lineage`, and restore either via `terraform state push` (incrementing `serial` cleanly) or version restoration followed by `terraform plan -refresh-only` to reconcile actual cloud reality.
