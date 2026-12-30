---
name: safe-dvc-gc-and-cloud-versioning
description: Run dvc gc carefully with --all-tags and --all-branches so shared remotes never lose released model artifacts.
---
# Safe Remote Garbage Collection & Tag Preservation

## Operational Guidance
- Never run dvc gc --cloud without explicit scope flags (--all-tags --all-branches --all-commits or --workspace + protected release tags), because pruning an unreferenced hash from a shared remote permanently breaks historical checkouts.
- Enable object versioning on the backing S3/GCS DVC remote bucket as a safety net against accidental dvc gc sweeps and pair it with lifecycle cleanup of noncurrent versions after 30 days.
