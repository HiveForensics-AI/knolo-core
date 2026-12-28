---
name: bloblang-mapping-and-unit-tests
description: Write fail-closed Bloblang transforms with explicit type assertions and YAML test suites in Benthos/Redpanda Connect.
---
# Bloblang Declarative Mappings, Error Checks & Built-In Unit Tests

## Deterministic Message Transforms
- Use `benthos` (`rpk connect`) Bloblang `.catch(...)` only for explicitly recoverable optional fields; allow schema-violating messages to flag `errored()` so downstream `switch` outputs route them to a DLQ instead of silently emitting `null` fields.
- Co-locate `_test.yaml` files and run `rpk connect test ./...` in CI to assert exact transformed payloads and metadata headers before deploying pipeline config changes.
