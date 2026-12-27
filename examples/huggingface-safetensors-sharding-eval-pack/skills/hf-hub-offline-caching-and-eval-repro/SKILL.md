---
name: hf-hub-offline-caching-and-eval-repro
description: Make ML inference pods immune to upstream Hub outages with HF_HUB_OFFLINE=1, pre-warmed volumes, and pinned evaluation revision hashes.
---
# Offline Serving & Reproducible Evaluation

## Runtime Operations
- Never download multi-gigabyte model weights from the public internet on every pod boot: pre-sync pinned commits into a read-only PVC/S3 mirror and run serving containers with `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1`.
- Enable `HF_HUB_ENABLE_HF_TRANSFER=1` (or `hf_xet`) during CI/build-stage downloads for saturating high-bandwidth links.
- Pin both model revision SHA and dataset revision SHA + chat template (`tokenizer_config.json`) in evaluation harnesses so benchmark comparisons remain reproducible.
