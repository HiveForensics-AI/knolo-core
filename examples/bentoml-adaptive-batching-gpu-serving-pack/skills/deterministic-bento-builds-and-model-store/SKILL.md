---
name: deterministic-bento-builds-and-model-store
description: Pin Python dependencies, CUDA wheels, and immutable model tags in bentofile.yaml for reproducible OCI images.
---
# Reproducible bentofile.yaml Packaging & Model Version Pinning

## Operational Guidance
- Pin exact package hashes and CUDA wheel indexes in bentofile.yaml alongside explicit model:version tags (never :latest) so bentoml containerize emits bit-reproducible OCI artifacts across CI and staging.
- Externalize multi-gigabyte LLM weights onto fast read-only NVMe PVC caches or object-storage init loaders instead of baking 20+ GB layers directly into container images.
