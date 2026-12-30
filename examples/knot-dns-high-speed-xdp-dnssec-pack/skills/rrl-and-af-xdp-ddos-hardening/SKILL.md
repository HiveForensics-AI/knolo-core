---
name: rrl-and-af-xdp-ddos-hardening
description: Enable Knot DNS Response Rate Limiting (mod-rrl) and Linux AF_XDP acceleration for high-QPS Anycast edges.
---
# Response Rate Limiting (mod-rrl) & AF_XDP Edge Acceleration

## Operational Guidance
- Attach mod-rrl (rate-limit, slip: 2) to public authoritative zones in knot.conf to neutralize DNS reflection and amplification attacks while keeping legitimate recursive resolvers unaffected.
- On bare-metal Anycast DNS nodes with supported NIC drivers, benchmark Knot DNS AF_XDP (xdp.listen) and journal-max-usage caps in staging to handle multi-million QPS floods with predictable memory.
