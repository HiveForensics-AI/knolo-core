---
name: etcd-snapshots-and-client-rbac
description: Automate Talos etcd snapshots via API and separate read-only operator talosconfigs from admin credentials.
---
# Talos API RBAC Separation & Automated etcd Recovery

## Operational Guidance
- Issue short-lived role-scoped client certificates (`os:reader`, `os:etcd:backup`) via `talosctl config new --roles` instead of distributing full `os:admin` `talosconfig` bundles to CI runners or read-only dashboards.
- Run scheduled `talosctl etcd snapshot` backups to encrypted off-cluster object storage and rehearse single-member recovery (`talosctl bootstrap --recover-from`) quarterly so quorum loss is recoverable without reinstalling nodes.
