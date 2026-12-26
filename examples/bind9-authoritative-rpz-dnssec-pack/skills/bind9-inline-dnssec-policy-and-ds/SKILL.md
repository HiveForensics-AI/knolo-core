---
name: bind9-inline-dnssec-policy-and-ds
description: Manage DNSSEC reliably in BIND 9 using built-in dnssec-policy (KASP) with ECDSAP256SHA256 instead of brittle manual dnssec-signzone cron jobs.
---
# BIND 9 Automated DNSSEC Policy (KASP)

## Signing Standards
- Use native `bind9` `dnssec-policy` (Key and Signing Policy) with `inline-signing yes;` and `algorithm ecdsap256sha256` (small signatures, no UDP fragmentation) rather than manual `dnssec-signzone` scripts.
- Never publish a new DS record at the parent registrar before the DNSKEY has propagated across all secondaries for at least one parent TTL, and verify with `delv` / DNSViz before finalizing rollovers.
- Separate authoritative-only servers (`recursion no;`) from internal recursive resolvers to prevent DNS amplification abuse.
