---
name: deterministic-builds-and-otel-telemetry
description: Pin Rust/TinyGo/JS Wasm toolchains in CI and export Spin OTLP traces and metrics.
---
# Reproducible Wasm Component Builds & OTLP Observability

## Operational Guidance
- Pin exact spin CLI, rustup wasm32-wasip1/wasip2 targets, and componentize-js versions in CI so spin build produces consistent optimized .wasm binaries.
- Enable Spin OpenTelemetry export (OTEL_EXPORTER_OTLP_ENDPOINT) so outbound HTTP subrequests and KV store lookups correlate cleanly with upstream gateway trace IDs.
