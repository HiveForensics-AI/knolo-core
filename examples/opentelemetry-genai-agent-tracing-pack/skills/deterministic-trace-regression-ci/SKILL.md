# Deterministic Offline Trace Regression Testing in CI

## Hazard

Relying exclusively on live production dashboards or paid LLM API calls to validate observability instrumentation causes silent telemetry regressions—missing spans, renamed semantic attributes, or broken parent-child links—to ship unnoticed into production.

## Checklist

1. Use an in-memory OpenTelemetry `InMemorySpanExporter` (Python) or `InMemorySpanExporter` (JS/TS) with deterministic mock model and tool fixtures so the entire tracing test suite runs offline at $0 API cost in under 2 seconds.
2. Snapshot canonical trace invariants in CI rather than volatile timestamps or random IDs: assert exact span operation sequences (`invoke_agent -> chat -> execute_tool -> chat`), zero orphaned spans, and presence of required `gen_ai.*` attributes.
3. Include at least one fault-injection scenario (e.g., transient HTTP 429 or tool timeout followed by successful retry) and verify that both the `ERROR` span and the recovery span share the same `trace_id`.
4. Validate exported span JSON against a strict schema check that rejects unexpected high-cardinality attribute keys and confirms zero unredacted secret patterns.
5. Archive the deterministic trace JSON fixture as a CI artifact so reviewers can diff span waterfalls directly in pull requests.
