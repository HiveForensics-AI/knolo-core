# Grafana k6 Load Testing, Arrival-Rate Scenarios, SLO Thresholds & CI Gates Pack

Original Apache-2.0 engineering runbook covering k6 constant-arrival-rate open models, strict p95/error thresholds, distributed k6-operator runs, and Prometheus remote-write.

## Included Skills
- `open-model-arrival-rate-and-thresholds` - Open-Model Arrival-Rate Scenarios & CI Threshold Gates
- `distributed-k6-and-metrics-correlation` - Distributed k6 Operator Runs & Prometheus Remote-Write Correlation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0862e69e277aed2578a6f0d288e67957339b9b188dbd0a682689cda4b3326dc0`)
- Verified `stateRoot`: `sha256-0fda36015d11af68d2d21360a91f1963610d7f342ed82d68be0054beca102ebb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/k6-grafana-load-testing-slo-thresholds-pack/build.mjs
node examples/k6-grafana-load-testing-slo-thresholds-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
