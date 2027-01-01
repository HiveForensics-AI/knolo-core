---
name: virtio-scsi-cpu-pinning-and-hugepages
description: Achieve near-bare-metal VM disk and network throughput on Linux KVM hosts.
---
# VirtIO-SCSI, CPU Host-Passthrough & HugePages Tuning

## Operational Guidance
- Configure guest disks with virtio-scsi (iothread + cache=none + io=native/io_uring + discard=unmap) and guest NICs with virtio-net multiqueue + vhost-net.
- Use host-passthrough (or lowest-common-denominator named CPU model for heterogeneous live-migration clusters) and align vCPU/RAM pinning to host NUMA nodes.
