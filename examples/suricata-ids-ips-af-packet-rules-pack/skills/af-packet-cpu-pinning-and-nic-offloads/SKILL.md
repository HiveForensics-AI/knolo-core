---
name: af-packet-cpu-pinning-and-nic-offloads
description: Pin Suricata AF_PACKET workers to NIC RSS queues with GRO/LRO/TSO offloads disabled for zero packet drops.
---
# AF_PACKET Zero-Copy Capture, CPU Pinning & NIC Offload Hygiene

## Operational Guidance
- Disable NIC hardware packet coalescing (LRO, GRO, TSO, GSO) on dedicated Suricata capture interfaces and pin af-packet cluster-type: cluster_qm threads 1-to-1 with NIC RSS queues and NUMA-local CPU cores.
- Monitor stats.capture.kernel_drops and decoder/stream memcap drops in eve.json continuously, sizing stream.memcap, flow.memcap, and ring-size before packet loss blinds detection.
