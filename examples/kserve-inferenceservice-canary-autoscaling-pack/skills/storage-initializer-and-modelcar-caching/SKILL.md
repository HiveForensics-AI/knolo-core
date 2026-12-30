---
name: storage-initializer-and-modelcar-caching
description: Accelerate KServe model startup with OCI Modelcars, pinned storageUri credentials, and local PVC caches.
---
# OCI Modelcars, Storage Initializer & Fast Model Startup

## Operational Guidance
- Prefer KServe OCI Modelcars or read-only local NVMe PersistentVolumes over downloading multi-gigabyte checkpoints from S3 on every pod scale-up so replica startup stays deterministic and fast.
- Bind storage-initializer access via least-privilege Kubernetes ServiceAccounts (IRSA/Workload Identity) scoped to read-only model artifact prefixes rather than cluster-wide static S3 keys.
