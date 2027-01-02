# Apache Pinot Star-Tree Indexes, Upserts & Real-Time Segment Commits Knowledge Pack

Original Apache-2.0 engineering runbook covering Apache Pinot Star-Tree index tuning, partial/full upsert memory bounds, consuming segment flush thresholds, and multi-stage engine limits.

## Included Skills
- `star-tree-and-inverted-indexes` - Pinot Star-Tree Indexes, Inverted vs Sorted Indexes & Dictionary Trade-Offs
- `realtime-upserts-and-heap-sizing` - Real-Time Upserts, Partition Alignment & Primary-Key Heap Ceilings
- `realtime-flush-and-tier-storage` - Consuming Segment Flush Thresholds & Broker Timeout Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 745dfb70817f21005c9ce0f7bdf766fdd9103206ca74642ce26f7562cedb92a1`)
- Verified `stateRoot`: `sha256-8b826fc4d6116b229715d75beea936de209e9b1de820d537f4f56b7a7864a674`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-pinot-realtime-star-tree-pack/build.mjs
node examples/apache-pinot-realtime-star-tree-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
