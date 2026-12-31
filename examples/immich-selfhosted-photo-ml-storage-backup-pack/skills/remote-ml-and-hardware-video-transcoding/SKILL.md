---
name: remote-ml-and-hardware-video-transcoding
description: Offload Immich CLIP/face ML inference to a GPU host and cap concurrency on ffmpeg hardware transcoding.
---
# GPU Machine-Learning Offload & Bounded FFmpeg Transcoding

## Operational Guidance
- Configure immich-machine-learning on a separate GPU workstation (with local CPU fallback) and set MODEL_TTL so large CLIP/insightface models unload from VRAM during idle hours.
- Enable VAAPI/QSV/NVENC hardware transcoding with bounded job concurrency (1-2 workers) so large initial photo imports do not saturate host memory or disk IOPS.
