---
name: report-ttl-and-etcd-size-guardrails
description: Configure Trivy Operator report TTLs and exclude short-lived batch namespaces to prevent etcd bloat.
---
# Etcd CRD Footprint Guardrails & Private Registry Auth

## Operational Guidance
- Set operator.scannerReportTTL (e.g. 24h) and exclude high-churn ephemeral Job namespaces via excludeNamespaces so thousands of historical VulnerabilityReport and SbomReport CRDs never bloat Kubernetes etcd.
- Bind imagePullSecrets cleanly via Workload Identity or dedicated read-only scan ServiceAccounts so Trivy Operator scans private corporate registry images without exposing write credentials.
