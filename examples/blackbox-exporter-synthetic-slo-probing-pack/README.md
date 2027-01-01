# Prometheus Blackbox Exporter Multi-Region HTTP/TLS/DNS Synthetic Probing Pack

Original Apache-2.0 engineering runbook covering Blackbox Exporter TLS expiry alerts, HTTP body/header assertions, DNS/TCP checks, and Prometheus relabel_configs.

## Included Skills
- `tls-expiry-and-http-assertions` - TLS Certificate Expiry Guardrails & Deep HTTP Probe Modules
- `multi-target-relabeling-and-egress-scope` - Prometheus Multi-Target Relabeling & SSRF Egress Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3e69d356db3c264bbb59007a66db4a143b3663d7039b5d589f8d37c677dccc72`)
- Verified `stateRoot`: `sha256-6b9166080c3e84d5009a8135aa7247998abfa525c59660c7789e17a5550a5ad7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/blackbox-exporter-synthetic-slo-probing-pack/build.mjs
node examples/blackbox-exporter-synthetic-slo-probing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
