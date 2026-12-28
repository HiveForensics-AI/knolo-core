# Google Cloud Memorystore for Valkey/Redis PSC Networking, Eviction Policies & RDB Snapshots Knowledge Pack

Managed GCP in-memory caching and cluster engineering for Memorystore for Valkey/Redis Private Service Connect, maxmemory-policy selection, and Standard HA failovers.

## Included Skills
- `memorystore-valkey-eviction-and-sizing` - Explicit maxmemory-policy (volatile-lru vs noeviction), 75% RAM Headroom & Key Expiry
- `memorystore-psc-ha-and-transit-encryption` - Standard HA Multi-Zone Replication, Private Service Connect (PSC) & AUTH + TLS
- `memorystore-rdb-persistence-and-monitoring` - RDB Snapshot Schedules, Maintenance Windows & Monitoring Evictions/Hit Ratio

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5996be2bd9d924a2d48d11bc195eb1a27f2c19b40b81f4a36986fb904a328ce5`)
- Verified `stateRoot`: `sha256-8f762ee8134c69631e76eb7145cb5765fc4f0dd542aa4f4f52e3944675568ab2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gcp-memorystore-valkey-psc-pack/build.mjs
node examples/gcp-memorystore-valkey-psc-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
