---
name: wasm-smartmodule-inline-transforms
description: Filter, map, and redact records inside Fluvio SPU engines using deterministic WebAssembly SmartModules.
---
# Deterministic WebAssembly SmartModule Pipeline Design

## Operational Guidance
- Push stateless filtering, JSON projection, and PII redaction into Fluvio WebAssembly SmartModules compiled with release optimizations so consumers receive pre-filtered streams with lower network egress.
- Keep SmartModules pure, allocation-light, and unit-tested with smdk test (including malformed-payload and empty-record cases) so bad input records route cleanly via lookback/error policies without crashing stream tasks.
