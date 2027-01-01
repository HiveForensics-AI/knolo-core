---
name: rdma-network-buffers-and-connauth
description: Maximize parallel throughput over RDMA while preventing unauthorized client mounts.
---
# InfiniBand/RoCE RDMA Tuning & connAuthFile Security

## Operational Guidance
- Deploy an identical 0400 connAuthFile across management, metadata, storage, and client nodes instead of running with connDisableAuthentication=true.
- Tune connRDMABufNum and connRDMABufSize alongside NIC MTU 9000/4092 and verify RDMA link selection with beegfs-net.
