# `nf_conntrack` Table Exhaustion and Timeout Tuning

When Linux's stateful connection tracking table fills (`nf_conntrack_count == nf_conntrack_max`), `dmesg` logs `nf_conntrack: table full, dropping packet` and the host silently drops brand-new legitimate TCP SYNs and UDP flows — often masquerading as random upstream network flakiness!

## Sizing and tuning safely

- Size `net.netfilter.nf_conntrack_max` cleanly for busy proxies, NAT gateways, and Kubernetes nodes (for example `262144`–`1048576`; each entry costs ~320 bytes of kernel slab RAM, so 524,288 entries costs only ~160 MiB RAM!) AND set the kernel module `hashsize = nf_conntrack_max / 4` (`/sys/module/nf_conntrack/parameters/hashsize`) so hash bucket chains stay O(1)!
- Check what is actually filling the table before simply doubling the limit (`conntrack -L | awk '{print $1,$4}' | sort | uniq -c | sort -rn`):
  - Huge `ESTABLISHED` TCP count -> legitimate concurrency or dead client connections (check `nf_conntrack_tcp_timeout_established`, default **432,000s = 5 days**! Lowering to `3600`–`86400`s cleans up vanished mobile/NAT clients fast).
  - Huge `UNREPLIED` UDP count -> DNS/metrics/NTP churn (tune `nf_conntrack_udp_timeout`, default `30s`, or exempt with `NOTRACK`).
  - Alert proactively when `nf_conntrack_count / nf_conntrack_max > 0.75`!
