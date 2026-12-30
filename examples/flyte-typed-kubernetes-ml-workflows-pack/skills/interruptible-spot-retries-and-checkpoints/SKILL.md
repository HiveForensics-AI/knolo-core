---
name: interruptible-spot-retries-and-checkpoints
description: Run stateless Flyte tasks on Spot GPU/CPU nodes with interruptible=True, retries, and Intra-Task Checkpointing.
---
# Interruptible Spot Savings & Intra-Task Checkpoint Recovery

## Operational Guidance
- Mark retryable preprocessing and training tasks interruptible=True with explicit retries >= 2 so Flyte schedules initial attempts on Spot/Preemptible nodes and falls back automatically to On-Demand on the final attempt.
- Use Flyte current_context().checkpoint inside multi-hour GPU training loops to persist epoch checkpoints to object storage so a Spot preemption resumes from the last saved epoch instead of epoch 0.
