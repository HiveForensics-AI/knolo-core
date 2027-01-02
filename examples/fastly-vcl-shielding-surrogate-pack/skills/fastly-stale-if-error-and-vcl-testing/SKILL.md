---
name: fastly-stale-if-error-and-vcl-testing
description: Keep sites online during 5xx origin outages with Fastly stale-if-error, lint VCL with falco in CI, and stream edge metrics in real time.
---
# Origin Resilience & VCL CI Hygiene

## Testing & Reliability
- Serve `stale-if-error` cached copies in `vcl_fetch` whenever `beresp.status >= 500 && beresp.status < 600` (with `stale.exists`) so origin deployment bugs never take down public storefront pages.
- Validate and unit-test custom VCL in CI using **falco** (`falco lint`, `falco test`) and manage Fastly services declaratively via Terraform rather than manual UI edits.
- Stream structured JSON edge logs (cache `HIT`/`MISS`/`PASS`, `fastly_info.state`, `time.elapsed.msec`) to BigQuery/Datadog/S3 for hit-ratio and 5xx alerting.
