---
name: serverstransport-and-graceful-lifecycle
description: Prevent 502 spikes during backend restarts and rolling upgrades.
---
# ServersTransport Timeout Tuning & Lifecycle Grace Periods

## Operational Guidance
- Configure entryPoints.websecure.transport.lifeCycle.requestAcceptGraceTimeout and graceTimeOut alongside Kubernetes preStop sleep so in-flight requests finish cleanly.
- Use structured JSON access logs filtered to status codes >= 400 or high duration to keep log ingestion affordable at scale.
