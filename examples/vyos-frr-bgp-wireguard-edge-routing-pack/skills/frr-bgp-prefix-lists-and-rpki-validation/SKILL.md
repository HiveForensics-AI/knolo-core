---
name: frr-bgp-prefix-lists-and-rpki-validation
description: Enforce strict inbound/outbound BGP prefix-lists, maximum-prefix caps, and RPKI ROA validation on VyOS FRR.
---
# Strict FRR BGP Prefix Filtering, Max-Prefix & RPKI

## Operational Guidance
- Attach explicit inbound and outbound route-maps/prefix-lists plus neighbor maximum-prefix limits and BFD fast failover on every eBGP peer so an upstream route leak cannot hijack traffic or OOM the RIB.
- Enable RPKI cache validators (StayRTR/Routinator) in VyOS protocols rpki and drop RPKI-invalid prefixes on internet transit sessions.
