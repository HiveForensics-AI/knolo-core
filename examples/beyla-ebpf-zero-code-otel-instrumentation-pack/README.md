# Grafana Beyla eBPF Zero-Code OpenTelemetry Instrumentation, Route Clustering & Overhead Guardrails Knowledge Pack

Original Apache-2.0 engineering runbook covering Beyla eBPF HTTP/gRPC/SQL auto-instrumentation, heuristic route grouping, Kubernetes metadata enrichment, and kernel/RBAC hardening.

## Included Skills
- `process-discovery-and-kernel-capabilities` - Targeted eBPF Process Discovery & Least-Privilege Capabilities
- `route-clustering-and-cardinality-control` - HTTP Route Clustering & Metric Cardinality Protection
- `trace-context-propagation-and-overhead-audit` - eBPF Trace Context Continuity & Host Overhead Auditing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ff2fac72053c1f346cad48e39dae29e4198d206a35213b8c61f7f47bb6215a09`)
- Verified `stateRoot`: `sha256-a6db402fb82e73c7c09e99b7d710b7ad9bcac3434a01035f62ff2d43e5825f23`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/beyla-ebpf-zero-code-otel-instrumentation-pack/build.mjs
node examples/beyla-ebpf-zero-code-otel-instrumentation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
