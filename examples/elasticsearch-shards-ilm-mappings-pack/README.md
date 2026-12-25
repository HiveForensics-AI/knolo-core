# Elasticsearch Shard Sizing, Mapping Explosion Guards & ILM Rollover Knowledge Pack

Apache-2.0 search/logging operations pack for Elasticsearch/OpenSearch shard sizing, dynamic mapping limits, ILM hot-warm-cold rollovers, and circuit-breaker heap safety.

## Included Skills
- `es-shard-sizing-ilm-rollover` - Elasticsearch Shard Sizing (10-50 GB), ILM Rollover & Oversharding Prevention
- `es-mapping-explosion-keywords` - Elasticsearch MappingExplosionGuard, Explicit Templates & Keyword vs Text
- `es-heap-circuit-breakers-queries` - Elasticsearch JVM Heap Cap (<=31 GB), Circuit Breakers & Deep Pagination

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bebccc6a1c604c4870f820e12b89201250edbd715c10c1dee9fd35bd7b24da34`)
- Verified `stateRoot`: `sha256-54066c7490c621fea9802fe74d886ca39ba015a5c16b87b3f9d9eae022397fe9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/elasticsearch-shards-ilm-mappings-pack/build.mjs
node examples/elasticsearch-shards-ilm-mappings-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
