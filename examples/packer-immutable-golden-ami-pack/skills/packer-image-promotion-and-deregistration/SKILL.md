---
name: packer-image-promotion-and-deregistration
description: Promote tested golden images through immutable channels and prune obsolete AMIs and EBS snapshots safely.
---
# Image Channel Promotion & Lifecycle Cleanup

## Lifecycle Operations
- Promote builds through explicit channels (`dev` -> `staging` -> `prod`) via SSM parameters or HCP Packer buckets rather than `most_recent = true` wildcard lookups in production Terraform.
- Retain the last N promoted prod images plus any AMI currently referenced by active Launch Templates/ASGs before deregistering old AMIs and deleting their backing EBS snapshots.
- Schedule weekly automated rebuilds so OS security patches roll out continuously without manual patching on live hosts.
