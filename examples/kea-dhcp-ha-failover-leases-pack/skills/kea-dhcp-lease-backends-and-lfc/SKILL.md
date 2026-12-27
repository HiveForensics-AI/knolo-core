---
name: kea-dhcp-lease-backends-and-lfc
description: Keep ISC Kea lease databases fast and prevent subnet IP exhaustion by tuning memfile LFC intervals and monitoring subnet utilization metrics.
---
# Lease Storage & Subnet Pool Capacity

## Storage & Capacity
- For most enterprises, prefer Kea's native `memfile` lease backend with `lfc-interval: 3600` (Lease File Cleanup) on fast local SSD over external SQL databases—`memfile` delivers orders-of-magnitude higher lease/sec throughput and survives DB maintenance windows.
- Scrape Kea statistics (`statistic-get-all` / `kea-exporter`) and alert when any subnet's `assigned-addresses / total-addresses > 80%` or `declined-addresses` spikes (indicating rogue static IPs on the VLAN).
- Keep `valid-lifetime` balanced (`3600–28800s` for Wi-Fi/office VLANs, shorter `600s` temporarily before planned IP/gateway migrations).
