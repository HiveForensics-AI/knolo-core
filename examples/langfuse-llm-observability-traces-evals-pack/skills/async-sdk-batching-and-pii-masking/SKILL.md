---
name: async-sdk-batching-and-pii-masking
description: Flush Langfuse LLM traces asynchronously with mask callbacks so observability never blocks user latency or leaks secrets.
---
# Non-Blocking Trace Flushing & In-SDK PII Redaction

## Operational Guidance
- Configure Langfuse SDKs with bounded flushAt/flushInterval batching and call langfuse.flushAsync() explicitly on serverless/short-lived worker shutdowns so trailing spans are not dropped while keeping request latency unaffected.
- Attach a deterministic mask function before trace serialization to strip Bearer tokens, SSNs, and raw payment details before payloads reach S3/ClickHouse storage.
