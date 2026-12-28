---
name: cloud-sql-auth-proxy-and-private-ip
description: Eliminate public exposure and static passwords on Google Cloud SQL using Private IP/PSC, Cloud SQL Auth Proxy or Language Connectors, and IAM authentication.
---
# Google Cloud SQL Secure Connectivity

## Connection Security
- Provision production `cloud-sql` instances with **Private IP** (or Private Service Connect) and `ipv4_enabled = false`—never add `0.0.0.0/0` to Authorized Networks.
- Connect applications via the **Cloud SQL Auth Proxy** (sidecar/binary) or official **Cloud SQL Language Connectors** (Go/Java/Python/Node) paired with **IAM Database Authentication** (`cloudsql.iam_authentication = on`), which handles mTLS encryption and automatic certificate rotation transparently.
- Configure graceful proxy shutdown (`--quitquitquit` / `--max-sigterm-delay=30s`) in Kubernetes pods so the Auth Proxy sidecar stays alive until the app container finishes draining active transactions.
