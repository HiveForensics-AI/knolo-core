---
name: disk-queues-tls-and-processor-pii-scrubbing
description: Enable Filebeat disk spool queues for downstream outages and drop noisy/sensitive fields at the edge.
---
# Edge PII Scrubbing, TLS Outputs & Disk-Queue Resilience

## Operational Guidance
- Use drop_fields, drop_event, and script/redact processors on Filebeat to strip health-check noise and Authorization headers before events leave the worker node.
- Configure queue.disk with capped max_size and verified TLS certificates on Elasticsearch/OpenSearch/Logstash/Kafka outputs so transient indexer restarts never drop audit events.
