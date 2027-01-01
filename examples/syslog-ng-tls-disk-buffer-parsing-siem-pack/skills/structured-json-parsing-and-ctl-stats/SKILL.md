---
name: structured-json-parsing-and-ctl-stats
description: Normalize raw syslog into structured fields and track dropped message counters.
---
# JSON/PatternDB Extraction & syslog-ng-ctl Telemetry

## Operational Guidance
- Use json-parser(), kv-parser(), or db-parser() inside syslog-ng to enrich logs with clean structured fields before shipping to OpenSearch/ClickHouse/Kafka.
- Scrape syslog-ng-ctl stats (or syslog-ng-ctl query get '*') to alert immediately whenever dropped > 0 or queued messages climb persistently.
