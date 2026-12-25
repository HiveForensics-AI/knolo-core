---
name: nccl-topology-and-collective-tuning
description: Optimize NCCL multi-node collectives with GPUDirect RDMA, NUMA pinning, and deterministic timeout diagnostics.
---
# NCCL AllReduce Topology, GPUDirect RDMA & Watchdog Timeouts

## Multi-Node Collective Efficiency
- Verify intra-node NVLink and inter-node GPUDirect RDMA (`nvidia-smi topo -m`, `NCCL_DEBUG=INFO`) before launching large training runs; accidental PCIe or TCP socket fallback cuts AllReduce bandwidth by 5-10x.
- Pin each GPU rank process to its local NUMA CPU socket and local NIC HCA (`NCCL_IB_HCA`) to avoid cross-QPI/UPI memory hops.
- Enable `TORCH_NCCL_ASYNC_ERROR_HANDLING=1` and `TORCH_NCCL_DUMP_ON_TIMEOUT=1` (Flight Recorder) so straggler ranks dump exact collective sequence numbers before failing.
