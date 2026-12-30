---
name: reusable-constructs-and-crd-imports
description: Encapsulate org security defaults inside reusable cdk8s Constructs and generate typed CRD bindings via cdk8s import.
---
# Reusable Platform Constructs & Typed CRD Bindings

## Operational Guidance
- Encapsulate mandatory platform baselines (non-root securityContext, PodDisruptionBudget, Prometheus annotations, NetworkPolicy, resource limits) inside shared cdk8s Constructs so product teams declare services in 20 lines of type-safe code.
- Run cdk8s import against pinned Kubernetes API and operator CRD schemas (cert-manager, Prometheus Operator, Gateway API) and commit generated bindings so invalid CRD field names fail compilation immediately.
