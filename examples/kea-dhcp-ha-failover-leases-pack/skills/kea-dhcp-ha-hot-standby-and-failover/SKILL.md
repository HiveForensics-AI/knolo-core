---
name: kea-dhcp-ha-hot-standby-and-failover
description: Eliminate single-point DHCP outages with ISC Kea High Availability hook libraries, tuned max-unacked-clients, and mTLS-secured HA control channels.
---
# ISC Kea DHCP High Availability

## HA Configuration Rules
- Deploy `kea-dhcp4` / `kea-dhcp6` in a 2-node HA pair (`libdhcp_ha.so`) using `hot-standby` (simplest) or `load-balancing` mode, configuring `heartbeat-delay` (`10000` ms), `max-response-delay` (`60000` ms), and `max-unacked-clients` (`5`) so partner-down failover triggers promptly without false takeovers during brief network jitter.
- Secure inter-peer `kea-ctrl-agent` HTTP channels with mutual TLS (`trust-anchor`, `cert-file`, `key-file`) and restrict control sockets to dedicated management interfaces.
- Verify time synchronization (Chrony/NTP) across both HA peers—clock skew >60s triggers Kea HA clock-skew warnings and disrupts lease sync in `dhcp`.
