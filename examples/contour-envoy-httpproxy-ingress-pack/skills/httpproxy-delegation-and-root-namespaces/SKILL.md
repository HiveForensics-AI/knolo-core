---
name: httpproxy-delegation-and-root-namespaces
description: Isolate TLS root HTTPProxy ownership with root-namespaces and typed path/header inclusion conditions.
---
# Multi-Team HTTPProxy Delegation & Root Namespace Isolation

## Operational Guidance
- Start Contour with --root-namespaces=ingress-roots so only platform-owned root HTTPProxy objects can bind production FQDNs and TLS certificates while app teams own included child routes.
- Reject cyclic or conflicting prefix inclusions by monitoring contour_dagcache_object_metric and HTTPProxy.status.currentStatus == valid in CI before rolling routing updates.
