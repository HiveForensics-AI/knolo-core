# `notrack` Bypass for High-PPS Services and SYN Flood Hygiene

Tracking every single UDP DNS query, BGP keepalive, or high-rate NetFlow/StatsD packet in `nf_conntrack` wastes CPU lock contention and slab memory unnecessarily.

## Safe `notrack` rules (and the pitfall to avoid)

- Attach a `raw` hook chain at priority `-300` (`type filter hook prerouting priority raw;`) with `notrack` for strictly stateless high-PPS traffic (for example local DNS port 53 or high-volume public edge services WITHOUT NAT!):
  - **CRITICAL TRAP**: `NAT` (`masquerade`/`snat`/`dnat`) REQUIRES connection tracking! NEVER apply `notrack` to traffic that must pass through `nat` chains, and ALWAYS add a corresponding `ct state untracked accept` rule (paired with explicit port/IP match!) in your `filter` chain — otherwise `policy drop` drops every untracked packet!
- Enable `net.ipv4.tcp_syncookies = 1` and consider `nftables` `synproxy` or per-source `meter` / dynamic `limit rate` sets to shed volumetric floods before exhausting `nf_conntrack` slots.
