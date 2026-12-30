# OWASP Coraza Go/Wasm Web Application Firewall, CRS Paranoia Tuning & False-Positive Exclusions Knowledge Pack

Original Apache-2.0 engineering runbook covering OWASP Coraza Envoy proxy-wasm deployment, DetectionOnly-before-Blocking rollouts, OWASP CRS exclusions, and JSON audit logs.

## Included Skills
- `detection-only-and-paranoia-level-calibration` - Audit-First DetectionOnly Rollouts & CRS Paranoia Calibration
- `scoped-rule-exclusions-and-body-caps` - Narrow Rule Exclusions & Request-Body Memory Guardrails
- `envoy-proxy-wasm-and-audit-redaction` - Envoy Proxy-Wasm Integration & PII-Safe WAF Audit Logs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6a1cfcfa49e99bad80b7991bc80d3c0999c2c90d3748d3367c3c0267d4790028`)
- Verified `stateRoot`: `sha256-6358f02136ba16721e3ee84f6f810ec5a31ec39646f155ec4676eba95e89d570`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/coraza-waf-envoy-owasp-crs-pack/build.mjs
node examples/coraza-waf-envoy-owasp-crs-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
