---
name: preset-inference-configs-and-lora-adapters
description: Customize KAITO preset inference ConfigMaps and versioned LoRA adapter OCI images reproducibly.
---
# Pinned Preset Inference Configs & OCI LoRA Adapter Governance

## Operational Guidance
- Override default vLLM flags (max-model-len, gpu-memory-utilization, tensor-parallel-size) via explicit KAITO inference.config ConfigMaps version-controlled in Git rather than mutating generated Deployments.
- Package fine-tuned LoRA adapters as immutable OCI images referenced in Workspace inference.adapters so base weights stay shared while domain adapters roll out independently.
