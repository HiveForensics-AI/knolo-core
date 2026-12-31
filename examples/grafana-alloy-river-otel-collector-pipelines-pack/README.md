# Grafana Alloy Programmable Telemetry Collector, River/Alloy Config Pipelines, Clustering & OTel Routing Knowledge Pack

Original Apache-2.0 engineering runbook covering Grafana Alloy declarative pipeline graphs, native clustering for scrape sharding, OTLP tail sampling, and WAL backpressure safety.

## Included Skills
- `alloy-clustering-and-scrape-sharding` - Native Alloy Clustering & Deterministic Scrape Sharding
- `otlp-batching-and-memory-limiter-guards` - OTLP Memory-Limiter Ordering & Bounded Sending Queues
- `live-debugging-and-secret-redaction` - In-Pipeline PII Redaction & Alloy UI Access Control

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fa09f56625e3dc6b1346a82244c5b29878f979a92b4e1a05ca3380ef51da582f`)
- Verified `stateRoot`: `sha256-a792bc27771ae440a927b2566d67e97eb1f42e207fc40d65aec92aed41592be1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/grafana-alloy-river-otel-collector-pipelines-pack/build.mjs
node examples/grafana-alloy-river-otel-collector-pipelines-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
