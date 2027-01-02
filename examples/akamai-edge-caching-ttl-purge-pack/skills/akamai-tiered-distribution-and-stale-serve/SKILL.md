---
name: akamai-tiered-distribution-and-stale-serve
description: Shield origin infrastructure behind Akamai with Tiered Distribution, Serve Stale on Origin Error, and Site Shield IP allowlisting.
---
# Origin Shielding & Stale-Serving Resilience

## Origin Protection
- Enable **Tiered Distribution** so global Akamai edge PoPs fetch cache misses through designated parent shield regions, cutting origin hit rates dramatically during cache purges.
- Configure **Serve Stale on Error** (`5xx` / timeout) with a bounded stale grace window so transient origin deploy failures do not cascade into public outages.
- Lock origin firewalls/ALBs strictly to Akamai **Site Shield** map CIDRs (plus an origin-verified secret header) so attackers cannot bypass Akamai WAF directly to your origin IP.
