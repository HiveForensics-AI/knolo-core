---
name: cri-multiline-and-k8s-filter-tuning
description: Keep Java/Python tracebacks intact without overloading kube-apiserver.
---
# CRI Multiline Stack Traces & Kubernetes Metadata Caching

## Operational Guidance
- Enable built-in Fluent Bit multiline.parser (cri, go, java, python) and Kube_Meta_Cache_TTL so DaemonSets do not hammer kube-apiserver on high-churn nodes.
- Drop noisy kube-probe access logs via grep exclude filters before serialization.
