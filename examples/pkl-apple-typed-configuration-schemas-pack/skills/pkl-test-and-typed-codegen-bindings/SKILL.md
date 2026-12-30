---
name: pkl-test-and-typed-codegen-bindings
description: Run pkl test unit suites on config logic and generate strongly-typed Go/Java/Kotlin/Swift config readers.
---
# Automated pkl test Suites & Strongly-Typed Codegen

## Operational Guidance
- Write pkl:test unit test files validating boundary cases and golden rendered outputs (pkl test) on every schema PR before regenerating downstream JSON, YAML, or Properties artifacts.
- Use official Pkl code generators (pkl-gen-go, pkl-gen-java, pkl-gen-swift) to emit strongly-typed runtime config structs directly from the same Pkl schema that generates deployment manifests.
