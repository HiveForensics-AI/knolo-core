---
name: hdr-histograms-and-ci-slo-gates
description: Export Vegeta binary results to JSON/HDR histograms and fail release pipelines on p99 or error regressions.
---
# HDR Latency Histograms & Automated CI Performance Gates

## Operational Guidance
- Persist raw binary output from vegeta attack and generate vegeta report -type=json and -type=hdrplot artifacts so p50, p95, p99, and p99.9 latencies are directly comparable across releases.
- Gate staging releases in CI by asserting success ratio >= 0.999 and latencies.99th within agreed SLO budgets, failing builds before performance regressions reach production.
