---
name: deployment-composition-and-resource-isolation
description: Isolate heterogeneous CPU/GPU models into independent Ray Serve deployments connected via DeploymentHandles.
---
# Heterogeneous Deployment Graphs & Fractional Resource Hygiene

## Operational Guidance
- Compose multi-stage pipelines (retriever -> reranker -> generator) as separate Ray Serve deployments called via async DeploymentHandle so each stage scales independently on matching CPU or GPU node groups.
- Avoid arbitrary fractional GPU sharing on latency-sensitive LLM workloads unless MPS/MIG isolation is enforced, because competing CUDA kernels can introduce unpredictable tail-latency jitter.
