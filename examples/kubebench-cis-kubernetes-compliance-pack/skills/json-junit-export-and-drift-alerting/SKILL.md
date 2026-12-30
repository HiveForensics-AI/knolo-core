---
name: json-junit-export-and-drift-alerting
description: Export structured kube-bench JSON/ASFF/JUnit reports on scheduled CronJobs to detect configuration drift.
---
# Scheduled Compliance CronJobs & Structured Drift Alerts

## Operational Guidance
- Run kube-bench via a weekly read-only Kubernetes CronJob outputting --json (or --asff for AWS Security Hub) and compare pass/fail counts against a versioned baseline so newly introduced kubelet or API-server flag drift alerts immediately.
- Treat kube-bench WARN items (manual verification controls such as RBAC least-privilege and secrets encryption) as tracked quarterly security review checklists rather than ignoring them silently.
