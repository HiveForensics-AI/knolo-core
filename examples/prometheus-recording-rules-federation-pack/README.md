# Prometheus Cardinality, Recording Rules & TSDB Durability Knowledge Pack

Apache-2.0 SRE reference pack for Prometheus TSDB retention, label cardinality governance, recording/alerting rules, and multi-cluster federation.

## Included Skills
- `prometheus-cardinality-relabel` - Prometheus CardinalityBudget & Metric Relabeling
- `prometheus-recording-alert-rules` - Prometheus Recording Rules, Rate Windows & Multi-Burn SLO Alerts
- `prometheus-tsdb-remote-write` - Prometheus TSDB WAL Durability & Remote-Write Queue Tuning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7425fb952c51bfedf3a833ff7162befa0fae569e5801e6cdb674bd85ffb76852`)
- Verified `stateRoot`: `sha256-d2c571cf8ce5c7f2cf00bffee6518b634cd3393575758451b10749c8f8ed6ea8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/prometheus-recording-rules-federation-pack/build.mjs
node examples/prometheus-recording-rules-federation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
