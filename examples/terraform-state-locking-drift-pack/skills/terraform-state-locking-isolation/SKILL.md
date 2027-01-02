---
name: terraform-state-locking-isolation
description: Structuring Terraform state files with encryption, native/DynamoDB locking, and safe StateLockRecovery procedures.
---

# Terraform Remote Backends, Blast-Radius Splitting & StateLockRecovery

## State Isolation & Locking
- Split remote state by environment and lifecycle tier (network/IAM foundation vs stateful databases vs stateless app clusters) so a bad apply cannot blast unrelated production tiers.
- Enable server-side encryption, object versioning, and state locking (S3 use_lockfile / DynamoDB or GCS/Azure native locks) on every backend.
- For StateLockRecovery after an aborted CI runner, verify zero running terraform processes exist before executing terraform force-unlock <LOCK_ID>; never run force-unlock while another apply is active.
