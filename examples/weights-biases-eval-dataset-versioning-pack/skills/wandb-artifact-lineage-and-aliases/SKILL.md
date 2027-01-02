---
name: wandb-artifact-lineage-and-aliases
description: Maintain full ML reproducibility in Weights & Biases by logging datasets and checkpoints as versioned Artifacts and referencing exact digests/aliases.
---
# W&B Artifact Lineage & Reproducibility

## Lineage Standards
- Track every training dataset split, evaluation benchmark, and model checkpoint via `run.use_artifact('org/proj/dataset:v12')` and `run.log_artifact(...)` in `wandb` so every promoted model has an immutable DAG back to its exact training data, code git SHA, and hyperparameters.
- Use mutable aliases (`production`, `staging`, `best`) strictly for promotion pointers while pinning reproducible training/eval jobs to immutable version numbers (`:v12`) or content digests.
- For multi-terabyte datasets in S3/GCS, log **Reference Artifacts** (`artifact.add_reference('s3://bucket/prefix')`) instead of duplicating raw blobs onto W&B storage.
