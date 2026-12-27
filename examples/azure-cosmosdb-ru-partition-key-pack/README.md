# Azure Cosmos DB Hierarchical Partition Keys, RU/s Sizing & Consistency Levels Knowledge Pack

Globally distributed NoSQL engineering for Azure Cosmos DB 20 GB logical partition limits, hierarchical partition keys, point reads, and RU/s throttling control.

## Included Skills
- `cosmosdb-hierarchical-partition-keys` - Hierarchical Partition Keys, 20 GB Logical Limits & Eliminating Cross-Partition Fanout
- `cosmosdb-indexing-policies-and-ru-budget` - Selective Indexing Policies, Composite Indexes & Autoscale RU/s 429 Handling
- `cosmosdb-consistency-change-feed-and-ttl` - Session Consistency Token Propagation, Change Feed Processors & Free TTL

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d229f606691936c22c83f1bf7763b71064dc11c78a5684bc9a8e653b6f361adf`)
- Verified `stateRoot`: `sha256-f38e33707baa8e35d0a69db0bbb4b5035d955ffc292c527bfa9cdbcfc9092178`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/azure-cosmosdb-ru-partition-key-pack/build.mjs
node examples/azure-cosmosdb-ru-partition-key-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
