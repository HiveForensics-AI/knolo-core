---
name: llamacpp-gbnf-grammars-and-server-security
description: Guarantee valid structured outputs in llama.cpp with JSON Schema/GBNF grammars while protecting llama-server behind auth proxies and max-token caps.
---
# Structured Decoding & Server Hardening

## Production Controls
- Pass OpenAI-compatible `response_format: { type: "json_schema", ... }` or GBNF grammars on extraction/classification calls so `llama-server` enforces syntactically valid JSON at token sampling time (still validate business semantics downstream).
- Bind `llama-server` strictly to `127.0.0.1` (`--host 127.0.0.1`) behind an authenticated reverse proxy (or pass `--api-key` + rate limits), disable `--slots` / `/props` debug endpoints publicly, and enforce client `max_tokens` + request timeouts.
- Monitor `/metrics` (`llamacpp:prompt_tokens_seconds`, `llamacpp:predicted_tokens_seconds`, `llamacpp:requests_deferred`) to autoscale before queue wait latency climbs.
