---
name: declarative-machineconfig-and-dry-run
description: Manage Talos Linux node settings via version-controlled MachineConfig patches and staged apply-config dry runs.
---
# Declarative MachineConfig Patching & Safe Apply Modes

## Operational Guidance
- Store base `controlplane.yaml`/`worker.yaml` secrets encrypted with SOPS and apply environment deltas via RFC 6902 or strategic-merge `--config-patch` files rather than editing live node configurations ad hoc.
- Always run `talosctl apply-config --dry-run` first and use `--mode=staged` or `--mode=try` with automatic rollback timeout for risky network or kernel-arg changes on remote bare-metal nodes without SSH access.
