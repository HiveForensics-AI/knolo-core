---
name: catalog-zones-and-quic-xfr-security
description: Provision hundreds of secondary zones declaratively via RFC 9432 Catalog Zones over XoT/TSIG.
---
# RFC 9432 Catalog Zones & Encrypted Zone Transfers

## Operational Guidance
- Use Knot DNS native Catalog Zones (catalog-role: generate on primary, catalog-role: interpret on secondaries) to add and retire domains across global Anycast edge nodes automatically without editing knot.conf on every server.
- Authenticate and encrypt primary-to-secondary zone transfers using TSIG keys combined with XFR-over-TLS (XoT) or QUIC so zone contents cannot be snooped or spoofed in transit.
