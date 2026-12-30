---
name: opt-in-vpa-recommendation-mode
description: Label Kubernetes namespaces for Goldilocks recommendation-only VPA objects without unwanted pod restarts.
---
# Opt-In Namespace Discovery & Safe Recommendation-Only VPAs

## Operational Guidance
- Enable Goldilocks selectively via namespace label goldilocks.fairwinds.com/enabled=true with updateMode=Off so VPA records live CPU and memory usage percentiles without ever evicting production pods automatically.
- Wait at least 7 days (covering weekly batch jobs and peak traffic windows) before adopting Goldilocks Lower/Target/Upper recommendations, and cross-check Prometheus long-term memory peaks for monthly spikes.
