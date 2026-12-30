---
name: envoy-proxy-wasm-and-audit-redaction
description: Run Coraza as an Envoy/Caddy plugin with redacted audit logs and automated CRS regression tests.
---
# Envoy Proxy-Wasm Integration & PII-Safe WAF Audit Logs

## Operational Guidance
- Pin exact coraza-proxy-wasm builds and OWASP CRS release tags in GitOps manifests and run Go/ftw CRS smoke tests in CI whenever adding custom SecRules.
- Configure SecAuditLogParts to omit raw Authorization headers, cookies, and sensitive POST bodies (or mask them in log collectors) before shipping Coraza alerts into SIEMs.
