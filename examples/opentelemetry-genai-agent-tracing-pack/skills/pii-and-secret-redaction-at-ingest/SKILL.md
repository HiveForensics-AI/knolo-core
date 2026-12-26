# Fail-Closed PII and Secret Redaction at Span Ingest

## Hazard

Default GenAI auto-instrumentation libraries can attach raw `gen_ai.prompt`, `gen_ai.completion`, and `gen_ai.tool.call.arguments` payloads directly to exported spans. In multi-tenant or regulated environments, a single unredacted tool call can leak bearer tokens, database DSNs, customer emails, or proprietary system prompts into third-party observability backends.

## Checklist

1. Keep raw prompt and completion capture disabled by default (`OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT=false`); opt in only in isolated staging environments with explicit retention limits.
2. Run a deterministic, fail-closed `SpanProcessor.on_end()` scrubber before any OTLP exporter runs, redacting high-entropy secrets (`sk-*`, `ghp_*`, `AKIA*`, JWT three-segment strings, `Bearer` headers, and URI credentials) with `[REDACTED]`.
3. Record cryptographic hashes (SHA-256) and byte lengths of tool arguments and outputs when audit correlation is required without exposing raw payloads.
4. Treat redactor exceptions as fail-closed: if an attribute value cannot be inspected or serialized safely, drop or replace the entire attribute with `[REDACTION_ERROR]` rather than exporting the raw value.
5. Maintain a regression test fixture containing synthetic API keys, JWTs, and emails and assert that zero raw secret substrings survive into the serialized OTLP export buffer.
