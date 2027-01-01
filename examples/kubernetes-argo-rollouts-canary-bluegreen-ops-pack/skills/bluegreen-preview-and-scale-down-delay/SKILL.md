---
name: bluegreen-preview-and-scale-down-delay
description: Verify full new releases on a private preview endpoint before flipping production traffic.
---
# Blue-Green Preview Services & Scale-Down Delay

## Operational Guidance
- Configure activeService and previewService on Blue-Green Rollouts with autoPromotionEnabled: false for high-risk releases and scaleDownDelaySeconds >= 300 for instant rollback.
- Keep ReplicaSet revisionHistoryLimit bounded (e.g., 3-5) and ensure HPA targets the Rollout resource rather than a standalone Deployment.
