# MongoDB WiredTiger Cache, ESR Indexes & Write-Concern Majority Knowledge Pack

Apache-2.0 document database pack for MongoDB replica-set writeConcern majority, ESR compound indexes, WiredTiger cache eviction pressure, and unbounded-array avoidance.

## Included Skills
- `mongodb-replica-write-concern` - MongoDB WriteConcernMajority, Read Concern & Oplog Window Sizing
- `mongodb-esr-indexes-unbounded-arrays` - MongoDB ESR Compound Indexes & Avoiding Unbounded Document Arrays
- `mongodb-wiredtiger-cache-txn` - MongoDB WiredTiger Cache Eviction & Short Multi-Document Transactions

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4ce865ee0bc74ec213d84350668385c496ed31839db2af1cc6297d12bbab7069`)
- Verified `stateRoot`: `sha256-8ae2b7b0ed0e12f60c5d4d09409a04e04835b86239646053bfc6204b6ccfde2c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/mongodb-wiredtiger-indexes-transactions-pack/build.mjs
node examples/mongodb-wiredtiger-indexes-transactions-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
