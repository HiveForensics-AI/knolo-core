# GitLab Runner Fleeting Autoscaling, Distributed S3 Cache & OIDC Job Security Pack

Original Apache-2.0 engineering runbook covering GitLab Runner Docker Autoscaler/Kubernetes executors, S3 build caches, ID token OIDC, and protected-branch runners.

## Included Skills
- `ephemeral-autoscaling-and-protected-runners` - Ephemeral Autoscaled Runners & Protected Branch Isolation
- `distributed-cache-and-artifact-expiry` - S3 Distributed Build Caches & Artifact Expiration Caps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 90c5f0721346814519680e83645f2062fed916b6cb0531dbfb24b284ad496e86`)
- Verified `stateRoot`: `sha256-496e64b928a5d3238e3aa74116f2afb028d5fe05bc602c0e69907c809465ff59`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gitlab-runner-autoscaling-fleeting-cache-pack/build.mjs
node examples/gitlab-runner-autoscaling-fleeting-cache-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
