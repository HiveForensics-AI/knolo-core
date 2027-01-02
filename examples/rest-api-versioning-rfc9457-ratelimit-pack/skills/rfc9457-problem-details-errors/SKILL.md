---
name: rfc9457-problem-details-errors
description: Standardize HTTP API error payloads using RFC 9457 application/problem+json without leaking internal details.
---
# RFC 9457 Problem Details & Safe Error Contracts

## Structured Error Envelopes
- Return `Content-Type: application/problem+json` following RFC 9457 (`rfc9457`) with stable `type` URI, `title`, `status`, `detail`, `instance`, and machine-readable `errors[]` field pointers.
- Never include stack traces, SQL fragments, or internal hostnames in `detail`; emit a correlation `request_id` header and log structured diagnostics server-side.
- Keep `type` URIs immutable across minor API releases so client retry and error-mapping logic does not break on copy edits.
