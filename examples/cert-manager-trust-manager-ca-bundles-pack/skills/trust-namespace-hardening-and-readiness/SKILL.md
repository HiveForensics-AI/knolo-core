---
name: trust-namespace-hardening-and-readiness
description: Lock down the trust-manager trust namespace RBAC so attackers cannot inject rogue root CAs cluster-wide.
---
# Trust Namespace Hardening & Rogue-CA Injection Defense

## Operational Guidance
- Restrict write access to the configured trust-manager trust namespace (typically cert-manager) exclusively to platform PKI automation, because any ConfigMap/Secret in that namespace referenced by a Bundle becomes globally trusted by workloads.
- Keep private CA signing keys strictly separate from public trust Certificates (never pointing a Bundle source at a tls.key field) and alert when Bundle status.conditions Ready != True.
