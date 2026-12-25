---
name: gpu-xid-ecc-and-node-cordon
description: Detect uncorrectable ECC/NVLink XID errors via DCGM and cordon unhealthy GPU nodes automatically.
---
# NVIDIA XID Error Triage, Row Remapping & Automated Node Drain

## Hardware Fault Isolation
- Stream NVIDIA DCGM metrics (`DCGM_FI_DEV_XID_ERRORS`, `DCGM_FI_DEV_ECC_DBE_VOL_TOTAL`, `DCGM_FI_DEV_ROW_REMAP_FAILURE`) into Kubernetes Node Problem Detector to cordon and drain nodes on fatal XIDs (48, 63, 64, 74, 79, 95).
- Run quick pre-flight `nccl-tests` `all_reduce_perf` checks on freshly provisioned nodes before admitting them into multi-node training pools.
