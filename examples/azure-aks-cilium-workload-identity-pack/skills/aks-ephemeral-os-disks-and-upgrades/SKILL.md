---
name: aks-ephemeral-os-disks-and-upgrades
description: Cut AKS node scale-out latency and IOPS throttling with Ephemeral OS Disks, max_surge rolling upgrades, and staggered auto-upgrade channels.
---
# Node Performance & Safe Upgrades

## Operations
- Configure `os_disk_type = "Ephemeral"` on node pools using VM SKUs with sufficient local temp/cache SSD (`Standard_D4ds_v5`+) for faster pod image pulls, lower latency, and zero managed OS disk cost.
- Configure `upgrade_settings { max_surge = "33%" }` (or `"1"` for small pools) alongside `PodDisruptionBudgets` and `node_os_upgrade_channel = "NodeImage"` / `NodeOS` inside scheduled **Planned Maintenance Windows**.
- Enable Azure Policy for AKS (Gatekeeper) to block privileged containers, `:latest` tags, and missing CPU/memory limits.
