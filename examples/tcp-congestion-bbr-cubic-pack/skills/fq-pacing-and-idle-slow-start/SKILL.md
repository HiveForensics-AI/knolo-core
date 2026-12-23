# `fq` Pacing Qdisc, `tcp_slow_start_after_idle`, and Path MTU

Enabling `net.ipv4.tcp_congestion_control = bbr` without configuring the `fq` (Fair Queue) packet scheduler cripples BBR's pacing precision and spikes microburst loss.

## Required companion Linux kernel settings

- Set `net.core.default_qdisc = fq` (or `fq_codel` for general routing / `fq` specifically for BBR pacing on host egress NICs) and verify live with `tc qdisc show dev <eth0>`.
- Set `net.ipv4.tcp_slow_start_after_idle = 0` on persistent HTTP/2, gRPC, and database connection pools: the default (`1`) resets `cwnd` back down after just 1 RTO of idle time, forcing cold slow-start latency penalties on keepalive connections!
- Enable `net.ipv4.tcp_mtu_probing = 1` (probing only on blackhole detection) on WAN/VPN/tunnel paths (WireGuard, IPsec, GRE) where ICMP `Fragmentation Needed` packets are stripped by middleboxes.
