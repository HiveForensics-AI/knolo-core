---
name: trace-to-profile-span-correlation
description: Attach OpenTelemetry span_id profile labels to link slow distributed traces directly to CPU flamegraphs.
---
# Trace-to-Profile Span Correlation & Regression Diffs

## Operational Guidance
- Instrument Go pprof labels or Java/Python Pyroscope OTel integrations so slow trace spans carry span_id metadata, enabling one-click flamegraph drilldowns from Grafana Tempo.
- Use Pyroscope diff views across canary and baseline git_sha tags during progressive rollouts to detect CPU or allocation regressions before full traffic shift.
