---
name: vector-vrl-safe-parsing-and-tests
description: Build fast, crash-free telemetry pipelines in Vector using Vector Remap Language (VRL) explicit error handling, reroute_dropped, and vector test unit suites.
---
# Vector Remap Language (VRL) & Pipeline Testing

## Transform Discipline
- Handle fallible `vrl` functions (`parse_json`, `parse_grok`, `parse_timestamp`) explicitly with `parsed, err = parse_json(.message)` rather than aborting (`!`) on malformed application logs, routing unparseable events via `drop_on_error` + `reroute_dropped = true` to a quarantine/dead-letter sink.
- Write declarative `tests:` blocks directly in `vector.toml` / `vector.yaml` asserting parsed fields, PII redaction, and routing tags, and gate PRs on `vector validate` + `vector test`.
- Prefer VRL `parse_json` / `parse_key_value` / `parse_regex` over legacy multi-step regex transforms for minimal CPU overhead.
