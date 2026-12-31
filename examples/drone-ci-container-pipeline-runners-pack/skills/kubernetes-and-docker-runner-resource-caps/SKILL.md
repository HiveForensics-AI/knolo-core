---
name: kubernetes-and-docker-runner-resource-caps
description: Cap Drone runner concurrency, CPU/memory limits, and ephemeral disk usage to prevent noisy-neighbor stalls.
---
# Drone Runner Concurrency & Ephemeral Workspace Guardrails

## Operational Guidance
- Configure DRONE_RUNNER_CAPACITY and Kubernetes step resource requests/limits explicitly so heavy Rust/C++ builds never starve sibling pipelines on shared CI nodes.
- Schedule periodic docker/containerd image and volume pruning on static Docker runners and stream build logs directly to S3/GCS when scaling past single-node SQLite to PostgreSQL.
