---
name: dbless-crd-reconciliation-and-gateway-api
description: Run Kong Ingress Controller in DB-less mode driven solely by Kubernetes Gateway API and Kong CRDs.
---
# DB-Less Kong Gateway API Reconciliation & Zero-DB Ops

## Operational Guidance
- Deploy Kong Ingress Controller (KIC) in DB-less mode so Kubernetes HTTPRoute, KongPlugin, and KongConsumer CRDs act as the single GitOps source of truth with zero external PostgreSQL dependency on the ingress critical path.
- Enable admission webhook validation on KIC CRDs so invalid regex paths, broken plugin schemas, or conflicting hostnames reject at kubectl apply / ArgoCD sync time instead of halting dataplane config reloads.
