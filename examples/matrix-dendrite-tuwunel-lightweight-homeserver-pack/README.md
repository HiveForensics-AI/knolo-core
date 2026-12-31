# Lightweight Matrix Homeservers (Tuwunel/Conduwuit & Dendrite), RocksDB/Postgres Tuning, Federation & Media Caps Pack

Original Apache-2.0 engineering runbook covering Tuwunel/Conduwuit Rust RocksDB and Dendrite Go homeservers, federation well-known delegation, registration tokens, and backup hygiene.

## Included Skills
- `rocksdb-backups-and-ulimit-tuning` - RocksDB File-Descriptor Sizing & Consistent Backups
- `registration-tokens-and-federation-allowlists` - Registration Token Lockdown & Federation Media Controls
- `coturn-hmac-and-sliding-sync-clients` - Hardened Coturn Relays & Native Sliding Sync Readiness

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2c0cc039e5e6c43a2de9c89bb3d6d3858e1d28738b9678321ce812ec4a9e4462`)
- Verified `stateRoot`: `sha256-5cf79fe3930d4d8e69d32625e6653c4d3540c2708349df992f5a9da8f0b99797`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/matrix-dendrite-tuwunel-lightweight-homeserver-pack/build.mjs
node examples/matrix-dendrite-tuwunel-lightweight-homeserver-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
