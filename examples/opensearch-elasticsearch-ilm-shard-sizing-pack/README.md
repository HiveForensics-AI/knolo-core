# OpenSearch & Elasticsearch Shard Sizing, ISM/ILM Rollover & Mapping Guardrails Pack

Original Apache-2.0 engineering runbook covering OpenSearch 10-50 GB shard targets, ISM hot-warm-delete rollover, dynamic mapping strictness, and heap caps.

## Included Skills
- `shard-sizing-and-mapping-explosion-prevention` - 10-50 GB Shard Targets & Strict Mapping Guardrails
- `jvm-heap-caps-and-dedicated-cluster-managers` - 31 GB Compressed-OOP Heap Ceiling & Cluster Manager Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e213eaa71dd6db689ad51a9ca5003079a1ca094f9e39dcf0139791cbf66aa7e6`)
- Verified `stateRoot`: `sha256-1d2942d05945003d683ec130b69253b2e2337bf9f61e9398de7bf7ce8f6df2cc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/opensearch-elasticsearch-ilm-shard-sizing-pack/build.mjs
node examples/opensearch-elasticsearch-ilm-shard-sizing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
