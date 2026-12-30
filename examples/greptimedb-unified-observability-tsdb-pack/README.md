# GreptimeDB Unified Time-Series & Log Storage, Region Partitioning & Object-Store Tiering Knowledge Pack

Original Apache-2.0 engineering runbook covering GreptimeDB tag/primary-key schema design, Mito2 region partitioning, OTLP/PromQL ingestion pipelines, and S3 compaction.

## Included Skills
- time-index-and-primary-key-ordering - Mito2 Schema Design, Primary-Key Ordering & TTL
- otlp-log-pipelines-and-backpressure - Declarative Ingest Pipelines & Batched Write Discipline
- object-store-cache-and-metasrv-ha - Distributed Metasrv HA & Object-Store Read Caching

## Verification Artifacts
- Pinned V5 Knowledge Image: verification/skills.v5 (sha256: f94e9c388239fe4c8cb9f93185fa3709bf3f426962a661f9c5d3597ee3ffbca8)
- Verified stateRoot: sha256-3d70288578df47a53490fff561e32b03a81d7a4af9463c70f64edbb3ce94d884
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under verification/.

## Reproducible Commands
node examples/greptimedb-unified-observability-tsdb-pack/build.mjs
node examples/greptimedb-unified-observability-tsdb-pack/verify.mjs

## License
Apache-2.0 (see LICENSE).
