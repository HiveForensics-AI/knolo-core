---
name: rbac-attack-path-and-admission-enforcement
description: Detect privileged RBAC escalation paths and enforce ValidatingAdmissionPolicy guardrails without breaking system pods.
---
# RBAC Attack-Path Triage & Safe Admission Enforcement

## Operational Guidance
- Audit Kubescape attack-path findings linking internet-facing workloads (Ingress/LoadBalancer) with cluster-admin, secrets read, or pods/exec RBAC verbs first, since those represent direct blast-radius chains.
- Roll out Kubernetes ValidatingAdmissionPolicy rules in Audit mode first and exclude kube-system explicitly before flipping critical controls (hostPath, privileged, allowPrivilegeEscalation) to Deny.
