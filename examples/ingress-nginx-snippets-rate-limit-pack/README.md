# Ingress-NGINX Annotation Snippet Security, Upstream Keepalive & Admission Webhooks Knowledge Pack

Kubernetes Ingress-NGINX hardening covering CVE-mitigating snippet bans, admission webhook validation, upstream keepalive tuning, and zero-downtime controller rollouts.

## Included Skills
- `ingress-nginx-snippet-security-and-webhooks` - Disabling allow-snippet-annotations, Enabling Validating Admission Webhooks & Risk Bounds
- `ingress-nginx-keepalive-timeouts-and-buffers` - Upstream Keepalive Pools, Real Client IP (use-forwarded-headers) & Proxy Buffer Tuning
- `ingress-nginx-zero-downtime-and-pdb` - Multi-Replica PDBs, preStop Drain Sleep & Preventing Reload Thrash on Endpoint Churn

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 89e4a29c203c6e06c4ee295256c92cfafe0edc5857f998fb779fd7760ea8fca2`)
- Verified `stateRoot`: `sha256-421f8a74a4ad9b7cab392465cb75b1446d6b506c27f10578d349a0ac3df7bda7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ingress-nginx-snippets-rate-limit-pack/build.mjs
node examples/ingress-nginx-snippets-rate-limit-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
