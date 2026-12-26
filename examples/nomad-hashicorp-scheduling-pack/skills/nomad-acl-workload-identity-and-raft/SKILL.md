---
name: nomad-acl-workload-identity-and-raft
description: Secure Nomad clusters with default-deny ACLs, native Workload Identities for Vault/Consul, and isolated odd-sized Raft servers.
---
# Cluster Security & Raft Operations

## Security & Quorum
- Run 3 or 5 dedicated Nomad servers with `bootstrap_expect` matching quorum size, separate from heavy workload client nodes, and automate `nomad operator snapshot save` to object storage.
- Enable Nomad ACLs with least-privilege namespace policies and adopt Nomad Workload Identities (`identity { env = true }`) for Vault JWT auth instead of static Vault tokens.
- Lock down raw `exec`/`raw_exec` task drivers on multi-tenant clients via client `options` allowlists.
