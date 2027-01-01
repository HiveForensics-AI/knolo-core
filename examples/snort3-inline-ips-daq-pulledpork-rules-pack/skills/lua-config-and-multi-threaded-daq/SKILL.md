---
name: lua-config-and-multi-threaded-daq
description: Deploy Snort 3 with packet threads pinned to NIC RSS queues using AF_PACKET or DPDK DAQ modules.
---
# Snort 3 Lua Config & Multi-Threaded LibDAQ

## Operational Guidance
- Disable NIC offloads (GRO, LRO, TSO) on capture interfaces so Snort 3 inspects true wire-sized frames without truncated stream reassembly.
- Validate snort.lua changes with snort -T -c /usr/local/etc/snort/snort.lua before reloading production inline IPS workers.
