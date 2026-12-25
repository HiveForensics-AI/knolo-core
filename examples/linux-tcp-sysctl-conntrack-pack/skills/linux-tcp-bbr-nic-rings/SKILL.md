---
name: linux-tcp-bbr-nic-rings
description: Pairing TCP BBR with fq pacing, monitoring rx_dropped/softirq backlog, and sizing socket buffers safely.
---

# Linux TCP BBR Congestion Control, fq Qdisc & NIC SoftIRQ/Ring Hygiene

## Throughput & Tail-Latency Tuning
- Pair `net.ipv4.tcp_congestion_control = bbr` with `net.core.default_qdisc = fq` for WAN/internet-facing edges to cut bufferbloat and tail latency under loss.
- Watch `/proc/net/softnet_stat` dropped/time_squeeze counters and `ethtool -S` RX ring drops; scale RSS queues across CPU cores before raising `netdev_max_backlog`.
