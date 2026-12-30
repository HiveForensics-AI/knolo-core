---
name: listener-host-and-mapping-scoping
description: Bind Emissary-ingress Listeners, TLS Hosts, and namespace-scoped Mappings with explicit host selectors.
---
# Declarative Listener/Host/Mapping Scoping & TLS Hygiene

## Operational Guidance
- Define explicit Listener CRDs (HTTP-to-HTTPS redirect on 8080, HTTPS TLS on 8443) and bind Host CRDs to cert-manager TLS Secrets with explicit mappingSelector labels so teams cannot hijack another domain's routes.
- Set explicit timeout_ms, connect_timeout_ms, and retry_policy on Emissary Mapping CRDs rather than inheriting unbounded defaults.
