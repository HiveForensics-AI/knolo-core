---
name: multi-worker-and-prometheus-metrics
description: Scale Fluentd past single-core Ruby GIL limits and alert on buffer queue growth.
---
# Multi-Worker CPU Scaling & monitor_agent Telemetry

## Operational Guidance
- Configure <system> workers N </system> with worker-safe inputs (or per-worker <worker 0> blocks for single-instance tail/systemd inputs) to utilize multi-core collectors.
- Enable in_prometheus and monitor_agent on loopback to alert on fluentd_output_status_buffer_queue_length and retry_count spikes.
