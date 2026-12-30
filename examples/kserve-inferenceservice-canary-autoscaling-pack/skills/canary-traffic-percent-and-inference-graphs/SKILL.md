---
name: canary-traffic-percent-and-inference-graphs
description: Promote new model versions progressively via KServe canaryTrafficPercent and Open Inference Protocol v2.
---
# Progressive Canary Rollouts & Standardized v2 Protocol Contracts

## Operational Guidance
- Set spec.predictor.canaryTrafficPercent (e.g. 10 -> 50 -> 100) on InferenceService updates while comparing latency, error rate, and business prediction drift between canary and previous revisions.
- Standardize clients on the KServe Open Inference Protocol (v2 REST/gRPC) across Triton, vLLM, and MLServer ClusterServingRuntimes so runtime swaps require zero client schema rewrites.
