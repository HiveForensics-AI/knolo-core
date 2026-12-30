# Aqua Trivy Operator Continuous Kubernetes Vulnerability, SBOM & RBAC Assessment Knowledge Pack

Original Apache-2.0 engineering runbook covering Trivy Operator VulnerabilityReport/SbomReport CRDs, server-mode DB caching, scan concurrency throttling, and Prometheus alerting.

## Included Skills
- `client-server-mode-and-scan-concurrency` - Trivy Operator ClientServer Mode & Scan Job Throttling
- `vulnerability-sbom-and-rbac-reports` - CRD-Driven Security Reporting & Exposed-Secret Triage
- `report-ttl-and-etcd-size-guardrails` - Etcd CRD Footprint Guardrails & Private Registry Auth

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 83a6ebcf8f23c2c387bf5d67d617d65048f96dce3fe2715e941bac777865510d`)
- Verified `stateRoot`: `sha256-c0cbf26bafb8a82395ecac2d3b6752cb7a1e94baa1d72f48ccd38afd035921f8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/trivy-operator-kubernetes-sbom-audit-pack/build.mjs
node examples/trivy-operator-kubernetes-sbom-audit-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
