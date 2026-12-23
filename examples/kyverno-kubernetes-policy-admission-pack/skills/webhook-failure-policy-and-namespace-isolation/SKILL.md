# Kyverno Admission Webhook Safety & Namespace Exclusions

## Configuring AdmissionFailureScope Without Cluster Lockout
A misconfigured ValidatingWebhookConfiguration with `failurePolicy: Fail` can deadlock Kubernetes control-plane recovery if Kyverno pods themselves cannot restart.
- Always exclude `kube-system` and the `kyverno` namespace in `resourceFilters` and webhook `namespaceSelector` (`AdmissionFailureScope`) so core DNS, CNI, and Kyverno replicas can recover even during policy controller outages.
- Roll out every new `ClusterPolicy` in `validationFailureAction: Audit` first, inspect `PolicyReport` / `ClusterPolicyReport` findings across all namespaces for at least one full release cycle, and only then flip to `Enforce`.
- Run the Kyverno admission controller with at least 3 replicas, a `PodDisruptionBudget` (`minAvailable: 2`), and explicit `webhookTimeoutSeconds` (`<= 10s`) so API server latency never spikes.\n