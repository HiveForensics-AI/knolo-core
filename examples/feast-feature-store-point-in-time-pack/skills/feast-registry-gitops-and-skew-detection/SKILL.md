---
name: feast-registry-gitops-and-skew-detection
description: Govern Feast feature definitions across teams using a remote SQL/S3 registry, CI feast plan/apply, and logged inference-time feature auditing.
---
# Registry GitOps & Training-Serving Parity

## MLOps Governance
- Store the Feast registry in PostgreSQL (`registry_type: sql`) or versioned S3/GCS (never a local file) and execute `feast plan` on PRs + `feast apply` strictly from CI on merge.
- Keep `OnDemandFeatureView` transformations pure, lightweight, and identically versioned across training and serving to eliminate training-serving skew.
- Log sampled online feature vectors served at inference time back to the offline store and compare distributions against training baselines weekly.
