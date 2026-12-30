---
name: typed-materializers-and-step-caching
description: Control ZenML artifact serialization with typed materializers and explicit enable_cache=False on live data steps.
---
# Typed Artifact Materializers & Deterministic Cache Control

## Operational Guidance
- Write explicit custom ZenML BaseMaterializer classes for non-standard domain objects (saving Parquet/JSON/safetensors rather than brittle pickle files) so artifacts stay readable across Python minor upgrades.
- Disable caching explicitly (@step(enable_cache=False)) on ingestion steps polling live warehouses or external APIs while keeping deterministic preprocessing and evaluation steps cached.
