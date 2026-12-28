---
name: wandb-offline-mode-secrets-and-cleanup
description: Keep HPC/GPU jobs immune to network outages and prevent secret leaks in W&B using WANDB_MODE=offline, config scrubbing, and artifact TTL policies.
---
# Offline Resilience & Security Hygiene

## Operations & Security
- On air-gapped or flaky HPC GPU clusters, run training with `WANDB_MODE=offline` so network blips never block training loops, then upload batches cleanly post-run via `wandb sync`.
- Never dump raw `os.environ`, database URIs, or API keys into `wandb.config` or logged stdout tables; pass an explicit allowlisted hyperparameter dict and set `WANDB_IGNORE_GLOBS` for sensitive local files.
- Attach `ttl` policies on intermediate epoch checkpoints while keeping final promoted release artifacts permanent.
