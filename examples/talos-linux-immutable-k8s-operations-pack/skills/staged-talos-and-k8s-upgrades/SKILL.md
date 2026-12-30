---
name: staged-talos-and-k8s-upgrades
description: Upgrade Talos OS images and Kubernetes control planes sequentially with etcd health gates and system extension schematics.
---
# Image Factory Schematics & Staged Control-Plane Upgrades

## Operational Guidance
- Pin exact Image Factory schematic IDs (`factory.talos.dev/installer/<schematic-id>:vX.Y.Z`) so required system extensions (`iscsi-tools`, `qemu-guest-agent`, `nvidia-container-toolkit`) survive every OS upgrade without drift.
- Upgrade one control-plane node at a time using `talosctl upgrade --preserve` and verify `talosctl etcd status` plus `talosctl health --wait-timeout 10m` between nodes before running `talosctl upgrade-k8s`.
