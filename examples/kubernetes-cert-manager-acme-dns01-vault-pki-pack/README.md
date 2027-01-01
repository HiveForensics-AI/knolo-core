# CNCF cert-manager ACME DNS-01, Vault PKI ClusterIssuers, Rotation Alerts & Trust-Manager Pack

Original Apache-2.0 engineering runbook covering cert-manager ClusterIssuer rate-limit safety, DNS-01 wildcard certs, private Vault PKI integration, and trust-manager bundles.

## Included Skills
- `staging-issuer-and-dns01-wildcards` - ACME Staging Dry-Runs & Scoped DNS-01 Credentials
- `vault-pki-issuer-and-rotation-policy` - Internal Vault PKI ClusterIssuer & Private Key Rotation
- `prometheus-expiry-alerts-and-crds` - Certificate Expiry SLIs & Safe CRD Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 23cd11621c50fe7e4872477bbecfbc85041d1f08bef0383d88a9ad4a95a6c009`)
- Verified `stateRoot`: `sha256-0d4ab7df71ea8759f7be0e15224a17ec1cb1f55988ef0eee6c7f6f13978eb769`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubernetes-cert-manager-acme-dns01-vault-pki-pack/build.mjs
node examples/kubernetes-cert-manager-acme-dns01-vault-pki-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
