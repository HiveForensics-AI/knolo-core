---
name: model-control-plane-and-docker-settings
description: Track model versions and promotion stages in ZenML Model Control Plane with pinned DockerSettings.
---
# Model Promotion Stages & Pinned Pipeline DockerSettings

## Operational Guidance
- Attach ZenML Model(name=..., version=...) metadata to training and evaluation pipelines, gating promotion from staging to production automatically on metric assertions.
- Pin exact parent_image digests and requirement lockfiles inside ZenML DockerSettings so remote orchestrator builds remain fast and deterministic.
