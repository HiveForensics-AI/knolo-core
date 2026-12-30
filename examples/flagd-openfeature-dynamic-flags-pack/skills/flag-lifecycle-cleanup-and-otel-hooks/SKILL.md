---
name: flag-lifecycle-cleanup-and-otel-hooks
description: Attach OpenFeature OpenTelemetry hooks for flag attribution and retire permanent release flags promptly.
---
# OpenTelemetry Flag Telemetry & Stale-Flag Retirement

## Operational Guidance
- Attach the OpenFeature OpenTelemetry hook so every evaluated flag key, variant, and reason records on active spans, letting incident responders immediately spot a newly flipped flag causing 5xx spikes.
- Tag short-lived release flags with owner and expiration dates in flagd metadata and enforce monthly cleanup sprints so dead branches do not accumulate indefinitely.
