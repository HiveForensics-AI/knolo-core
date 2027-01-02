# AWS DynamoDB Single-Table Access Patterns, Hot-Partition Mitigation & GSI Projection Hygiene Knowledge Pack

NoSQL modeling and scaling practices for AWS DynamoDB partition-key cardinality, GSI throttling backpressure, conditional writes, and TTL archival.

## Included Skills
- `dynamodb-partition-keys-and-hot-spots` - High-Cardinality Partition Keys, Write Sharding & Avoiding Full Table Scans
- `dynamodb-gsi-backpressure-and-projections` - GSI Write-Throttling Backpressure, KEYS_ONLY/INCLUDE Projections & Sparse Indexes
- `dynamodb-conditional-writes-ttl-and-pitr` - Optimistic Conditional Expressions, TTL Free Expiration & Continuous PITR

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 965a429101bb2ed6a6444b2faf224d8f7e3d3682914bc902abe45f6005d8ca3e`)
- Verified `stateRoot`: `sha256-3dd7401078cf257224322466ce5a45e219cd7abb4e973612236b30217bc8e695`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-dynamodb-gsi-hot-partition-pack/build.mjs
node examples/aws-dynamodb-gsi-hot-partition-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
