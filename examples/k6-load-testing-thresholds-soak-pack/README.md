# Grafana k6 Arrival-Rate Scenarios, SLO Threshold Gates & Soak-Test Diagnostics Knowledge Pack

Performance engineering practices for Grafana k6 open-model arrival-rate load testing, CI threshold gates, avoiding coordinated omission, and memory-leak soak tests.

## Included Skills
- `k6-arrival-rate-and-coordinated-omission` - Open-Model constant-arrival-rate Executors & Avoiding Coordinated Omission
- `k6-thresholds-tags-and-ci-gates` - Per-Endpoint Thresholds, Low-Cardinality URL Grouping & CI Regression Gates
- `k6-soak-spike-and-loadgen-hygiene` - Soak Tests for Leaks, Load-Generator Resource Checks & Discard Response Bodies

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 19fb6a35970aab5f886eb9a475d3ced89a925eecb6a9aa5ac1a3fe8ce01be392`)
- Verified `stateRoot`: `sha256-11b94917f8d2e8bdf072d29b99cac7d76c75dbd2f52043ba0aafaadd1d199c92`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/k6-load-testing-thresholds-soak-pack/build.mjs
node examples/k6-load-testing-thresholds-soak-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
