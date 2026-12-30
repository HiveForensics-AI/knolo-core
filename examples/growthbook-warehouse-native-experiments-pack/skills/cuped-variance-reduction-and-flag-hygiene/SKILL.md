---
name: cuped-variance-reduction-and-flag-hygiene
description: Use GrowthBook CUPED variance reduction and consistent bucketing attributes for faster statistically sound decisions.
---
# CUPED Variance Reduction & Clean Sticky Bucketing

## Operational Guidance
- Enable CUPED pre-exposure variance reduction in GrowthBook for high-variance revenue and retention metrics while locking experiment duration and primary metrics before launch to prevent p-hacking.
- Use GrowthBook Sticky Bucketing only when mid-experiment targeting or traffic shifts must preserve user assignment continuity, and archive/remove completed experiment flags promptly after 100% rollout.
