# Safe ZSK and KSK Key Rollover Timing

Removing an old `DNSKEY` or `DS` record before cached RRsets expire at global recursive resolvers breaks validation for every user whose resolver still holds the previous record in cache.

## Mandatory TTL wait windows

- **ZSK (Zone Signing Key, flags `256`) pre-publish rollover**:
  1. Publish new ZSK in the `DNSKEY` RRset FIRST and wait at least `max(DNSKEY_TTL)` + propagation delay before signing records with it.
  2. Sign the zone with the new ZSK (keeping the old ZSK still published in `DNSKEY`!) and wait at least `max(zone_record_TTLs)` so every cached old `RRSIG` expires.
  3. Remove the old ZSK only after all old `RRSIG`s have aged out of caches.
- **KSK (Key Signing Key, flags `257`) rollover & DNS provider migration**:
  - Publish the new KSK (`DNSKEY`), upload the new `DS` record at the registrar (Wait: during DNS provider migrations, BOTH old and new providers must serve BOTH keys or temporarily run a clean DS-removal wait of `parent_DS_TTL` BEFORE moving unsigned!), wait at least `parent_DS_TTL + DNSKEY_TTL`, and NEVER delete the active `DS` record prematurely while `DNSKEY`s are out of sync.
- Prefer modern elliptic-curve algorithm **13 (`ECDSAP256SHA256`)** or **15 (`ED25519`)** with **SHA-256 (`digest type 2`)** `DS` records — small signatures avoid UDP fragmentation and retire legacy SHA-1 (`digest type 1`) and RSA-1024 keys.
