---
name: blast-radius-and-rbac-scoping
description: Bound LitmusChaos pod-delete and network-loss experiments with PODS_AFFECTED_PERC, namespace RBAC, and abort switches.
---
# Blast-Radius Caps & Namespace-Scoped Chaos RBAC

## Operational Guidance
- Start production chaos experiments with PODS_AFFECTED_PERC: 25 or TOTAL_CHAOS_DURATION: 30 and explicit appinfo.applabel selectors rather than broad namespace wildcards.
- Bind ChaosRunner ServiceAccounts strictly via namespace-scoped Role (never cluster-admin) unless testing node-level drain/cordon, and wire an automatic engineState: stop abort trigger to alertmanager firing webhooks.
