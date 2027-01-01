---
name: retry-budgets-and-native-sidecars
description: Avoid retry storms and Job exit hangs in Linkerd-injected pods.
---
# Retry Budgets, Timeouts & Kubernetes Native Sidecars

## Operational Guidance
- Enable Kubernetes native sidecar containers (proxy.nativeSidecar: true) so Batch Jobs terminate cleanly without manual proxy shutdown hooks.
- Cap ServiceProfile retryBudget retryRatio to 0.2 or lower and mark only strictly idempotent GET/HEAD routes as isRetryable.
