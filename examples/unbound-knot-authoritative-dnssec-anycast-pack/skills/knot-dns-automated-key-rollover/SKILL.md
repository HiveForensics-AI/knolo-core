---
name: knot-dns-automated-key-rollover
description: Eliminate manual DNSSEC signature expiration outages.
---
# Knot DNS Automated ZSK/KSK Rollover & Catalog Zones

## Operational Guidance
- Use Knot DNS automatic DNSSEC policy (ECDSAP256SHA256) with CDS/CDNSKEY publication and monitor signature remaining lifetime via knotc zone-status.
- Pair authoritative DNS servers with BGP anycast health checks (ExaBGP/BIRD) that withdraw routes immediately if local DNS queries fail.
