# Continuous Profiling, RED/USE Signals & Error-Budget Burn Governance Knowledge Pack

Apache-2.0 SRE observability pack for low-overhead continuous CPU/alloc profiling, RED vs USE telemetry coverage, exemplars linking metrics to traces, and SLO error-budget policies.

## Included Skills
- `sre-slo-error-budget-policy` - SLI Selection, ErrorBudgetBurnPolicy & Release Freeze Governance
- `sre-red-use-exemplars` - RED/USE Golden Signals & Metrics-to-Traces Exemplar Correlation
- `sre-continuous-profiling-overhead` - Low-Overhead Continuous CPU/Memory Profiling & Flamegraph Diffs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 71b291bf1d0946db0c06e8980b62b95e096c999beb1e42fae32bc3159166a746`)
- Verified `stateRoot`: `sha256-39c8f99c7e630030035fe40606436d7a88a762b2b983f71ce43e3b0e369735a5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/opentelemetry-ebpf-profiling-slo-pack/build.mjs
node examples/opentelemetry-ebpf-profiling-slo-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
