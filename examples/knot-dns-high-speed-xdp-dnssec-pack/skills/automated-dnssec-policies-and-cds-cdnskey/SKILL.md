---
name: automated-dnssec-policies-and-cds-cdnskey
description: Configure Knot DNS policy blocks for hands-free ZSK/KSK rollovers with automated CDS/CDNSKEY publication.
---
# Automated Knot DNSSEC Policies & Zero-Touch Key Rollovers

## Operational Guidance
- Define reusable policy blocks in knot.conf (algorithm: ecdsap256sha256, zsk-lifetime: 90d, ksk-lifetime: 365d, cds-cdnskey-publish: rollover) so knot-dns automates ZSK and KSK rollovers cleanly without manual cron scripts.
- Verify parent registrar DS synchronization via knotc zone-ksk-submitted (or automated submission check-interval) and alert immediately if a KSK rollover stalls past its propagation window.
