---
name: eks-control-plane-logs-and-access-entries
description: Secure EKS clusters cleanly with EKS Access Entries (replacing aws-auth ConfigMap), selective audit/authenticator logs, and timely minor upgrades.
---
# Cluster Access & Upgrade Governance

## Operations
- Migrate off the fragile `kube-system/aws-auth` ConfigMap onto native **EKS Access Entries** (`authentication_mode = API`), scoping CI and admin SSO roles via AWS-managed Access Policies (`AmazonEKSClusterAdminPolicy`, `AmazonEKSViewPolicy`).
- Enable `audit` and `authenticator` control-plane log types (setting explicit CloudWatch Log Group retention, e.g. 30–90 days) while evaluating cost before enabling verbose `api`/`controllerManager`/`scheduler` streams.
- Upgrade EKS minor versions on a regular cadence before clusters enter costly **EKS Extended Support** (`$0.60/hr` vs `$0.10/hr` per cluster).
