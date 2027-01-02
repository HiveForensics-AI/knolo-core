---
name: vault-agent-tmpfs-and-init-vs-sidecar
description: Deliver secrets securely into Kubernetes pods with HashiCorp Vault Agent Injector using tmpfs memory volumes, Kubernetes SA JWT auth, and sidecar lease renewal.
---
# Vault Agent Injector Delivery Architecture

## Secret Injection Standards
- Keep `vault-agent` rendered secrets strictly inside in-memory `emptyDir: { medium: Memory }` (`tmpfs`) volumes (default in Vault Agent Injector) so credentials never touch worker node disks or get serialized into Kubernetes etcd `Secret` objects.
- Use **Init + Sidecar** mode (`vault.hashicorp.com/agent-inject: "true"`) for **dynamic leased secrets** (database creds, PKI TLS certs) so the sidecar continuously renews leases and re-renders before expiry; use **Init-Only** (`agent-pre-populate-only: "true"`) strictly for short-lived batch Jobs so sidecars do not keep completed Jobs running forever.
- Authenticate pods using dedicated per-service Kubernetes `ServiceAccount` roles bound to exact `namespace` + `serviceaccount_name`.
