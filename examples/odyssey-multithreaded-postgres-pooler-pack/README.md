# Yandex Odyssey Multi-Threaded PostgreSQL Pooler, Lag-Aware Routing & Graceful Reloads Knowledge Pack

Original Apache-2.0 engineering runbook covering Odyssey multi-worker CPU scaling, transaction-pool lag checks, PAM/SCRAM auth rules, and zero-drop binary reloads.

## Included Skills
- `multi-worker-threading-and-pool-caps` - Multi-Threaded Worker Scaling & Client Connection Ceilings
- `lag-aware-routing-and-target-session-attrs` - Replication-Lag Watchdogs & Primary/Replica Routing
- `scram-tls-and-online-graceful-reloads` - TLS/SCRAM Authentication & Zero-Drop Config Reloads

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: db5f50910dca6bcdfeb900c09e126c726ccb4f2d51ebb4e25903fe6e379c67e0`)
- Verified `stateRoot`: `sha256-b63978632ae5181623107e80ea0d9e9a2b07d5ea9164b9d49002e3d2142a6b5e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/odyssey-multithreaded-postgres-pooler-pack/build.mjs
node examples/odyssey-multithreaded-postgres-pooler-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
