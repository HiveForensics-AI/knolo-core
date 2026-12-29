# Bandwidth-Delay Product (BDP) and Socket Buffer Tuning

Neither CUBIC nor BBR can saturate a fast long-distance link if Linux's TCP send/receive buffer caps clamp the in-flight window below the path's BDP.

## Exact BDP calculation

- `BDP (bytes) = (Bandwidth_bps / 8) * RTT_seconds`.
- Example: a `10 Gbps` link with `40 ms` RTT has `BDP = (10e9 / 8) * 0.04 = 50 MB`! With Linux's default `net.ipv4.tcp_wmem` max of `4 MB`, a single TCP flow caps out at `4 MB / 0.04s = 800 Mbps` (< 10% of the link!) regardless of congestion control!

## Safe sysctl tuning rules

- Raise `net.core.rmem_max`, `net.core.wmem_max`, and the 3rd (max) tuple element of `net.ipv4.tcp_rmem` and `net.ipv4.tcp_wmem` to `~2x BDP` (for example `16777216`–`67108864` bytes for 10G WAN hosts) while keeping the 2nd (default) element moderate so idle connections do not waste RAM!
- Keep `net.ipv4.tcp_window_scaling = 1` enabled (mandatory for windows > 64 KiB) and NEVER set `SO_SNDBUF`/`SO_RCVBUF` manually on sockets in application code unless required, because manual `setsockopt` disables Linux's dynamic TCP auto-tuning!
