---
name: spu-partition-replication-and-retention
description: Size Fluvio Streaming Processing Units (SPUs), partition replication factors, and segment retention bounds.
---
# Fluvio SPU Replication Topology & Segment Retention Bounds

## Operational Guidance
- Deploy at least 3 Fluvio Streaming Processing Units (SPUs) across distinct availability zones with topic replication-factor >= 2 and explicit segment-size/retention-time policies so disk growth stays bounded.
- Keep Streaming Controller (SC) metadata storage backed by reliable Kubernetes CRDs or persistent volumes and verify SPU online status via fluvio cluster spu list before draining nodes.
