# Certbot & Lego ACME TLS Automation, DNS-01 Wildcard Challenges, Deploy Hooks & Rate-Limit Resilience Pack

Original Apache-2.0 engineering runbook covering Certbot/lego DNS-01 scoped tokens, staging-first validation, --deploy-hook atomic reloads, and Let's Encrypt rate-limit safety.

## Included Skills
- `staging-validation-and-scoped-dns01-tokens` - Staging-First ACME Validation & Scoped DNS-01 Tokens
- `deploy-hooks-and-systemd-renewal-monitoring` - Atomic --deploy-hook Reloads & Expiry Monitoring
- `ecdsa-keys-and-shared-cluster-cert-storage` - ECDSA Key Defaults & Centralized Multi-Node Issuance

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 82f54b276c224804cbf085d485be2f0702a65f6fdb5a6e0a9ef1f92d3895c7c0`)
- Verified `stateRoot`: `sha256-5b6ba46ae42c4c792debc7212685f1debe8e7fdff3f0192417d1a3921813150e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/certbot-acme-dns01-wildcard-automation-pack/build.mjs
node examples/certbot-acme-dns01-wildcard-automation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
