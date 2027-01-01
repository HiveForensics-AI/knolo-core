---
name: manifest-pinning-and-lifecycle-deregistration
description: Promote tested image IDs cleanly into Terraform/ASG rollouts.
---
# Manifest Artifact Pinning & Automated Image Deprecation

## Operational Guidance
- Emit packer-manifest.json with commit SHA and SBOM digests so downstream OpenTofu/Terraform modules pin exact immutable image IDs.
- Tag images with expiration metadata and automate deprecation/deregistration of old AMIs and backing EBS snapshots.
