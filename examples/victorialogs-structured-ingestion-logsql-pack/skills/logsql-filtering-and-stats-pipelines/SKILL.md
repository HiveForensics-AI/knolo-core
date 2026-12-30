---
name: logsql-filtering-and-stats-pipelines
description: Write index-friendly LogsQL queries using time/stream filters first and streaming stats/topK pipes.
---
# Fast LogsQL Query Patterns & Streaming Incident Triage

## Operational Guidance
- Place time range (_time:15m), stream selector, and exact phrase/word filters before regex or unpack_json pipes so VictoriaLogs skips non-matching data blocks via bloom filters.
- Use streaming stats by (service, status) count() and sort/limit pipes for real-time error-budget triage instead of exporting raw log lines to external scripts.
