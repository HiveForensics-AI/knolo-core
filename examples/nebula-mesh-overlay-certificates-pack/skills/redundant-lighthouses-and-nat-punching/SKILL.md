---
name: redundant-lighthouses-and-nat-punching
description: Deploy multi-region Nebula Lighthouses with static public UDP endpoints and tuned punchy hole-punching.
---
# Multi-Region Lighthouse Redundancy & NAT Traversal

## Operational Guidance
- Run at least two Nebula Lighthouses across separate regions/ASNs on static public IPs with am_lighthouse: true and list all of them in static_host_map so peer discovery survives single-region outages.
- Enable punchy.punch: true and punchy.respond: true with relay.am_relay: true on Lighthouses so symmetric-NAT clients automatically fall back to relayed tunnels without losing connectivity.
