# Memgraph In-Memory Cypher Graph Indexing, Kafka Streaming Ingestion & Snapshot Recovery Knowledge Pack

Original Apache-2.0 engineering runbook covering Memgraph label/property indexing, storage-mode selection, real-time Kafka/Redpanda Cypher streams, and WAL/snapshot tuning.

## Included Skills
- `label-property-indexes-and-cypher-plans` - Memgraph Index Selection & Cypher Query Plan Auditing
- `storage-modes-and-memory-guardrails` - Storage-Mode Selection & In-Memory RSS Headroom
- `wal-snapshots-and-kafka-streams` - Snapshot/WAL Durability & Streaming Graph Ingestion

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 52c0c0165067d3a0f01c5b6aca4501c2ea8ee2733dc5501b41da7e8a20d39584`)
- Verified `stateRoot`: `sha256-ddd5373d147b4c0a1578dbfdb2e432157db7cc25ab838e55091a876c6883987e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/memgraph-cypher-inmemory-graph-pack/build.mjs
node examples/memgraph-cypher-inmemory-graph-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
