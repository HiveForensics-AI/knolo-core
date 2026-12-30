---
name: route-based-xfrm-interfaces-and-bgp
description: Prefer Linux XFRM interfaces (if_id_in/if_id_out) with FRR BGP over brittle policy-based IPsec selectors.
---
# Route-Based XFRM Interfaces & Dynamic BGP Failover

## Operational Guidance
- Configure strongSwan route-based tunnels using Linux XFRM interfaces (if_id_in/if_id_out with local_ts=0.0.0.0/0, remote_ts=0.0.0.0/0) and run FRR BGP over the XFRM links so dual-ISP tunnel failover and subnet additions require zero IPsec rekeying.
- Clamp TCP MSS (for example 1360-1380 bytes) on XFRM interfaces via nftables/iptables to prevent PMTUD black-holing over Encapsulating Security Payload (ESP) overhead.
