---
name: apisix-etcd-ha-and-admin-security
description: Secure and stabilize Apache APISIX control planes by isolating 3-node etcd clusters, locking down admin_key/allow_admin, and enabling mTLS.
---
# Apache APISIX Control-Plane & etcd Hygiene

## Architecture & Security
- Back `apisix` with a dedicated 3-node (or 5-node) **etcd** cluster (never share Kubernetes' control-plane etcd!) with TLS client auth, or run APISIX **Standalone Mode** (`apisix.yaml`) for pure immutable GitOps environments.
- Always rotate the default `admin_key` immediately, restrict `deployment.admin.allow_admin` strictly to internal CI/bastion CIDRs, and keep the Admin API on an internal-only port (`9180`).
- Automate periodic `etcdctl snapshot save` and schedule `etcd` auto-compaction (`auto-compaction-retention: "1"`) so high-churn route updates never hit etcd's 2 GB MVCC space quota.
