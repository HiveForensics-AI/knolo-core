---
name: reproducible-dvc-yaml-stage-dags
description: Declare explicit deps, params, outs, and metrics in dvc.yaml so dvc repro skips unchanged pipeline stages.
---
# Deterministic dvc.yaml Stage Graphs & Param Tracking

## Operational Guidance
- Declare every input script, dataset directory, and params.yaml key explicitly in dvc.yaml stages so dvc repro executes only invalidated downstream stages and commits exact MD5/SHA hashes into dvc.lock.
- Commit dvc.yaml, dvc.lock, and .dvc pointer files in the same Git commit as code edits so checking out any historical commit plus running dvc checkout restores exact code, data, and model weights together.
