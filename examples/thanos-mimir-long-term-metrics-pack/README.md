# Thanos & Grafana Mimir Long-Term Metrics Compaction, Deduplication & S3 Caching Knowledge Pack

Global multi-cluster Prometheus scaling with Thanos/Mimir object-storage blocks, HA replica deduplication, query-frontend caching, and compactor singleton safety.

## Included Skills
- `thanos-mimir-dedup-and-external-labels` - Unique Prometheus external_labels, Replica Deduplication & Ingest Cardinality Limits
- `thanos-mimir-compactor-and-downsampling` - Single-Writer Compactor Safety, 5m/1h Downsampling & Retention Hygiene
- `thanos-mimir-query-frontend-and-store-cache` - Query-Frontend Splitting/Caching, Store-Gateway Index Cache & Split-Interval Sizing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bfdd0da8ca5bdc93149b06d6b172ecbb6aca04f651e7b9e391f6bee527d67a84`)
- Verified `stateRoot`: `sha256-a3aaedd1a4e7e5c66d4d3319f6ae2b845e0581e39eb47fce930474616501393b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/thanos-mimir-long-term-metrics-pack/build.mjs
node examples/thanos-mimir-long-term-metrics-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
