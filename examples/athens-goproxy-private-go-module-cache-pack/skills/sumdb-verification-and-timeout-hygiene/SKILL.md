---
name: sumdb-verification-and-timeout-hygiene
description: Keep GOSUMDB verification enabled for public modules and tune ATHENS_GO_GET_WORKERS and download timeouts.
---
# Public SumDB Verification & Download Concurrency Guards

## Operational Guidance
- Keep GOSUMDB=sum.golang.org active for all public modules (ATHENS_SUM_DBS) so Athens verifies cryptographic module checksums before persisting artifacts into your corporate cache.
- Tune ATHENS_TIMEOUT and ATHENS_GO_GET_WORKERS with Prometheus/OpenTelemetry metrics on cache hit ratio and upstream fetch latency.
