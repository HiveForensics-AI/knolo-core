# KurrentDB Event Sourcing Streams, Persistent Subscriptions & Scavenge Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering KurrentDB (EventStoreDB) stream design, optimistic concurrency checks, persistent subscription checkpointing, and chunk scavenging.

## Included Skills
- `stream-granularity-and-optimistic-concurrency` - Bounded Aggregate Streams & Optimistic Concurrency Control
- `catchup-vs-persistent-subscriptions` - Catch-Up Read-Model Checkpointing vs Persistent Competing Consumers
- `cluster-quorum-and-scavenge-hygiene` - Cluster Quorum Stability & Chunk Scavenging Operations

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0b65e2d1bbfba3614d7870ba2c6be8f22a7ae9ffc0a7badad6f68713a754a669`)
- Verified `stateRoot`: `sha256-af4954e4a6f73b5ba15bf3b62cdf9f2214bc8922ad5a246077c04969f35f098e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kurrentdb-event-sourcing-projections-pack/build.mjs
node examples/kurrentdb-event-sourcing-projections-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
