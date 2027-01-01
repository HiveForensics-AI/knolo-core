---
name: immutable-machineconfig-and-disk-encryption
description: Eliminate configuration drift and SSH attack surfaces on Kubernetes hosts.
---
# Declarative MachineConfig & TPM2/KMS State Partition Encryption

## Operational Guidance
- Manage Talos Linux node configurations strictly through Git-versioned machine config patches (talosctl apply-config --dry-run) with EPHEMERAL and STATE partition encryption backed by TPM2 or KMS.
- Generate reproducible boot images with required drivers (iscsi-tools, qemu-guest-agent) via Talos Image Factory schematic IDs.
