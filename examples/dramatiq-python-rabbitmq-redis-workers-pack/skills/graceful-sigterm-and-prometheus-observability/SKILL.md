---
name: graceful-sigterm-and-prometheus-observability
description: Align Kubernetes terminationGracePeriodSeconds with Dramatiq worker drain time and export Prometheus metrics.
---
# Graceful SIGTERM Draining & Prometheus Worker Telemetry

## Operational Guidance
- Set Kubernetes terminationGracePeriodSeconds above the longest actor time_limit and run dramatiq with --processes and --threads sized to GIL vs I/O workload profiles.
- Enable Dramatiq's Prometheus middleware (dramatiq_message_duration_milliseconds, dramatiq_messages_inprogress) and alert on dead-letter queue depth growth.
