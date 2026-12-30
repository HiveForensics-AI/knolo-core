---
name: dnssec-ecdsa-signing-and-key-backups
description: Sign zones with PowerDNS ECDSA-P256 DNSSEC keys, monitor RRSIG freshness, and back up cryptokeys securely.
---
# Automated ECDSA DNSSEC Signing & Cryptokey Escrow

## Operational Guidance
- Prefer compact ECDSA Algorithm 13 (ECDSAP256SHA256) with NSEC3 narrow/standard parameters via pdnsutil secure-zone so signed DNS responses stay small and resist UDP fragmentation and amplification.
- Back up the PowerDNS cryptokeys table encrypted at rest and monitor signature validity windows before rotating KSK/DS records at parent registrars.
