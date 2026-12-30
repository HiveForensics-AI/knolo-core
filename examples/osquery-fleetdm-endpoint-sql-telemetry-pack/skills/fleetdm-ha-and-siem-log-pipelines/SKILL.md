---
name: fleetdm-ha-and-siem-log-pipelines
description: Scale stateless FleetDM servers over MySQL+Redis and stream osquery JSON results directly to S3/Kinesis/SIEM.
---
# Stateless FleetDM Scaling & Streaming SIEM Log Pipelines

## Operational Guidance
- Deploy multiple stateless FleetDM servers behind TLS backed by managed MySQL and Redis (for live-query pub/sub and rate limiting), rotating enroll secrets cleanly per host team.
- Configure FleetDM to ship osquery status and result logs directly to S3/Kinesis/Firehose/PubSub (or Vector/Fluent Bit) rather than storing raw telemetry inside Fleet's operational MySQL database.
