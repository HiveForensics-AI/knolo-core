# Apache Pekko / Akka Cluster Sharding, Split Brain Resolver & Event-Sourced Recovery Knowledge Pack

Distributed JVM actor-system engineering for Apache Pekko/Akka Cluster Sharding, Split Brain Resolver strategies, persistence snapshots, and dispatcher isolation.

## Included Skills
- `pekko-split-brain-resolver-and-quorum` - Split Brain Resolver (keep-majority), Auto-Downing Bans & Coordinated Shutdown
- `pekko-sharding-passivation-and-snapshots` - Shard Count Math, Entity Passivation & Event-Sourcing Snapshots
- `pekko-dispatcher-isolation-and-serialization` - Blocking Dispatcher Isolation, Explicit Jackson/Protobuf Serializers & Backpressure

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8ca976660d390be7f020c531f9583eec87efd48ea5ee1f5923379ae501781f9c`)
- Verified `stateRoot`: `sha256-05af186ef8d24a17a76dcdaf03b998ce6557efe7ca0674e70e493454dc9fbba6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/akka-pekko-cluster-sharding-pack/build.mjs
node examples/akka-pekko-cluster-sharding-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
