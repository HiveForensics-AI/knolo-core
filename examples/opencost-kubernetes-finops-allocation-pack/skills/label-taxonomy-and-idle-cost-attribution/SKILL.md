---
name: label-taxonomy-and-idle-cost-attribution
description: Enforce standard team/service/env Kubernetes labels and attribute idle cluster slack transparently.
---
# Chargeback Label Taxonomy & Transparent Idle-Waste Attribution

## Operational Guidance
- Require consistent cost-attribution labels (app.kubernetes.io/part-of, team, cost-center, env) via admission policy so OpenCost /allocation/compute queries break down spend cleanly without giant __unallocated__ buckets.
- Track idle node cost explicitly (shareIdle=false during engineering efficiency reviews, shareIdle=true for executive full-burdened chargeback) so teams see both direct usage and over-requested slack.
