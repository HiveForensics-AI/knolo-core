# Ingress-NGINX Production Hardening, Upstream Keepalive, Rate Limiting, mTLS & ModSecurity Pack

Original Apache-2.0 engineering runbook covering Ingress-NGINX ConfigMap tuning, upstream keepalive pools, snippet security lockdown, and zero-downtime reloads.

## Included Skills
- `snippet-lockdown-and-cve-hardening` - Annotation Snippet Lockdown & Admission Webhook Validation
- `upstream-keepalive-and-buffer-tuning` - Upstream Keepalive Pools, Timeouts & Worker Sizing
- `rate-limiting-mtls-and-prometheus-slis` - Edge Rate Limits, Client mTLS & Ingress Latency SLIs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 108f5953f2d1aef790c93e2419e8ba91e0d891162960147407f9ea2fc6a1f036`)
- Verified `stateRoot`: `sha256-a288f5d81bccee8d90b745a0f33fcfac452761ef009bd896d04cb122b1ea35b0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubernetes-ingress-nginx-rate-limit-mtls-tuning-pack/build.mjs
node examples/kubernetes-ingress-nginx-rate-limit-mtls-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
