---
name: pipeline-rules-and-disk-journal-headroom
description: Parse and redact logs in Graylog Processing Pipelines instead of heavy legacy extractors and monitor disk journals.
---
# Processing Pipelines, PII Masking & Disk Journal Safety

## Operational Guidance
- Prefer Graylog Processing Pipelines (grok/regex/parse_json + drop_message/remove_field for noise and secrets) over legacy input extractors for higher throughput and clear stage ordering.
- Size message_journal_max_size on fast SSDs to absorb several hours of OpenSearch maintenance without dropping GELF/Syslog inputs, alerting immediately when journal uncommitted entries climb.
