---
name: tsig-axfr-ixfr-and-hidden-primary
description: Deploy PowerDNS in a hidden-primary topology replicating signed zones to edge secondaries over TSIG-signed AXFR/IXFR.
---
# Hidden-Primary Architecture & TSIG-Authenticated Zone Transfers

## Operational Guidance
- Keep the PowerDNS primary (backed by PostgreSQL/MySQL) completely private off the public internet and push zone updates to public edge secondaries via NOTIFY + TSIG-authenticated AXFR/IXFR (allow-axfr-ips strictly scoped).
- Use SOA-EDIT-API=DEFAULT or EPOCH on API-managed zones so every REST record edit increments the SOA serial monotonically and triggers immediate secondary sync.
