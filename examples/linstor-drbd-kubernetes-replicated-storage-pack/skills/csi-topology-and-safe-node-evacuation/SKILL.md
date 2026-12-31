---
name: csi-topology-and-safe-node-evacuation
description: Use WaitForFirstConsumer StorageClasses with LINSTOR CSI and evacuate satellites cleanly before hardware maintenance.
---
# CSI Topology-Aware Scheduling & Safe Satellite Evacuation

## Operational Guidance
- Configure Piraeus/LINSTOR StorageClasses with volumeBindingMode: WaitForFirstConsumer and autoPlace + allowRemoteVolumeAccess policies aligned to failure domains (topology.kubernetes.io/zone).
- Before decommissioning a storage node, run linstor node evacuate <node> and confirm all resources reach UpToDate on replacement satellites before powering down.
