---
name: weighted-canaries-and-header-routing
description: Run progressive HTTPRoute weight splits, header/query matching, and request mirroring in NGINX Gateway Fabric.
---
# Progressive Weighted Canaries & Deterministic Route Matching

## Operational Guidance
- Shift production traffic progressively using HTTPRoute backendRefs weights (e.g. 95/5 -> 50/50 -> 0/100) and isolate internal QA traffic via exact HTTP header match rules on the same hostname.
- Attach explicit timeouts (request and backendRequest) on HTTPRoute rules so slow backend endpoints fail cleanly rather than tying up NGINX worker connections.
