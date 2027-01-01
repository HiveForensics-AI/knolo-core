---
name: staged-upgrades-and-etcd-member-recovery
description: Upgrade OS and Kubernetes versions without losing cluster quorum.
---
# Staged Control-Plane Upgrades & Clean etcd Member Replacement

## Operational Guidance
- Run talosctl upgrade --preserve=true one control-plane node at a time, verifying talosctl health and etcd member health between nodes.
- Remove failed control-plane nodes cleanly with talosctl etcd remove-member before reprovisioning replacements.
