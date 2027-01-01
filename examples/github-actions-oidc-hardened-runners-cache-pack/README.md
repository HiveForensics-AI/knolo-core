# GitHub Actions OIDC Zero-Secret Deployments, SHA Pinning & Runner Hardening Pack

Original Apache-2.0 engineering runbook covering GitHub Actions third-party action SHA pinning, cloud OIDC federation, least-privilege permissions, and cache poisoning defense.

## Included Skills
- `sha-pinning-and-least-privilege-tokens` - Full Commit-SHA Action Pinning & Minimal GITHUB_TOKEN Scope
- `cloud-oidc-and-ephemeral-runners` - Short-Lived Cloud OIDC Federation & Ephemeral Self-Hosted Runners

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d58b175754c2ee27c68b8854bca14844f0ab82e302d6eb7c339c12c74732a1fc`)
- Verified `stateRoot`: `sha256-4633b654fc3576a8c1ec0db11c2dfe165c5b9e2bdbdf4a485a80d36d69b96594`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/github-actions-oidc-hardened-runners-cache-pack/build.mjs
node examples/github-actions-oidc-hardened-runners-cache-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
