---
name: admission-controller-and-preemption-fences
description: Run YuniKorn admission controller in plugin mode with preemption fences protecting critical SLAs.
---
# Preemption Fences & Admission Controller Safety

## Operational Guidance
- Set preemption.policy=fence on SLA-critical production queues in YuniKorn so workloads inside those queues can never be preempted by sibling teams while still allowing unused guaranteed capacity to be borrowed safely.
- Exclude kube-system and core cluster infrastructure namespaces via admissionController.filtering.processNamespaces / bypassNamespaces so core Kubernetes controllers continue using the default scheduler unimpeded.
