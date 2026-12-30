---
name: event-logs-rbac-and-ttl-cleanup
description: Ship Spark event logs to S3 for History Server diagnostics and enforce SparkApplication TTL cleanup.
---
# History Server Event Logs, Scoped RBAC & Pod Cleanup TTLs

## Operational Guidance
- Enable spark.eventLog.enabled=true pointing at a scoped S3/GCS bucket read by Spark History Server so engineers can diagnose skew, GC pauses, and spill stages after ephemeral executor pods terminate.
- Set spec.timeToLiveSeconds and restartPolicy (OnFailure with bounded retries) on SparkApplication CRDs and bind each team namespace to a dedicated least-privilege Spark ServiceAccount.
