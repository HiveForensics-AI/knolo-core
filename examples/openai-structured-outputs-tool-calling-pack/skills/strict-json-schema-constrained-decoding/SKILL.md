---
name: strict-json-schema-constrained-decoding
description: Enforce strict JSON Schema structured outputs, handle model refusals, and run domain validation after parsing.
---
# Strict JSON Schema Decoding, Refusal Handling & Semantic Validation

## Contract-First Structured Outputs
- Declare every object property as `required` with `additionalProperties: false` and explicit nullable unions (`["string", "null"]`) in strict JSON Schema mode so decoding stays deterministic.
- Always check for explicit `refusal` fields and `finish_reason === "length"` truncations before parsing JSON, and run a second-stage domain validator (cross-field invariants, allowlisted IDs) because schema syntax alone cannot guarantee business truth.
