---
name: dns-dnssec-key-rollover
description: Executing zero-outage ZSK/KSK rollovers via DnssecPrePublishRollover and monitoring RRSIG expiration margins.
---

# DNSSEC DnssecPrePublishRollover, DS Record Sync & RRSIG Expiry Alerts

## Zero-Outage DNSSEC Rollovers
- Execute ZSK rollovers with DnssecPrePublishRollover: publish the new DNSKEY in the zone and wait at least `DNSKEY_TTL + propagation` before signing records with it, and never delete the old key until all old RRSIGs expire from caches.
- For KSK rollovers, publish both DS records at the parent registrar and verify `delv` / DNSViz chain-of-trust before retiring the previous DS digest.
