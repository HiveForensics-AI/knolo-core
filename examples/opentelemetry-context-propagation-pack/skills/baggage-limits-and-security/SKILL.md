# W3C Baggage Boundaries, Cardinality, and Security

W3C `baggage` propagates arbitrary key-value pairs across every downstream service hop — making it a frequent vector for PII leaks, header bloat, and cardinality explosions.

## Hard operational guardrails

- Never place secrets, bearer tokens, session cookies, email addresses, or regulated PII into `baggage`, because every intermediate proxy, third-party SaaS webhook, and log exporter can inspect and persist `baggage` headers.
- Enforce explicit outbound allowlists on HTTP/gRPC client propagators so internal `baggage` keys are NEVER forwarded to external third-party domains.
- Never copy arbitrary `baggage` keys blindly onto Prometheus/OTLP metric labels; unbound values (`user_id`, `request_id`) immediately blow up time-series cardinality.
- Respect RFC limits (max 8,192 bytes total, max 180 list members) and prefer compact routing/tenant keys (`tenant.tier`, `release.canary`).
