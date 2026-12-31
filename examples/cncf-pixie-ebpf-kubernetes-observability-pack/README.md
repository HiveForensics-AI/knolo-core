# CNCF Pixie Zero-Instrumentation eBPF Kubernetes Observability, PxL Scripts, Vizier Memory Budgets & OTel Export Pack

Original Apache-2.0 engineering runbook covering Pixie PEM eBPF memory caps, PxL HTTP/gRPC/SQL query scripts, OpenTelemetry plugin export, and PII redaction.

## Included Skills
- `pem-memory-budget-and-kernel-compatibility` - PEM Ring-Buffer Memory Sizing & Kernel BTF Readiness
- `pii-redaction-and-data-access-restrictions` - Restricted Data-Access Mode & PII Redaction Guardrails
- `otel-plugin-export-and-pxl-flamegraphs` - OpenTelemetry Long-Term Export & Live PxL Triage

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b83874363a66ce21b914ba07b9832fd36aff142dc9d95e56480b03eb88d6d65f`)
- Verified `stateRoot`: `sha256-a5e35c016b2873f267c925baeb369d037dd0cdf40a26e22c3a84d3f382c730a2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cncf-pixie-ebpf-kubernetes-observability-pack/build.mjs
node examples/cncf-pixie-ebpf-kubernetes-observability-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
