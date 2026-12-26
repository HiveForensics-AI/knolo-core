---
name: k6-thresholds-tags-and-ci-gates
description: Turn k6 tests into automated CI quality gates using http.url tag grouping, p(95)/p(99) thresholds, and abortOnFail safety.
---
# Threshold Gates & Metric Cardinality Control

## Automated Verification
- Always pass `{ tags: { name: 'GET /items/:id' } }` on dynamic URLs so k6 aggregates metrics per route instead of exploding memory with unique per-ID time series.
- Define explicit SLO thresholds in `options.thresholds` (e.g. `http_req_failed: ['rate<0.01']`, `'http_req_duration{name:checkout}': ['p(95)<250', 'p(99)<600']`) so CI exits non-zero on regressions.
- Add `abortOnFail: true` with `delayAbortEval: '30s'` on staging/prod-like runs to halt traffic automatically if error rates breach safety limits.
