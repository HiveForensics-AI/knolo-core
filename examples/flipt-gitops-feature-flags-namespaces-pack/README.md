# Flipt Git-Backed Feature Flags, Namespace Isolation, Declarative Rollouts & Read-Only Edge Serving Knowledge Pack

Original Apache-2.0 engineering runbook covering Flipt declarative Git storage backend, namespace/segment isolation, client-side evaluation, and OIDC/API auth.

## Included Skills
- `git-storage-backend-and-pr-reviews` - GitOps Declarative Feature Flags & Zero-DB Read-Only Serving
- `namespaces-segments-and-client-evaluation` - Namespace Isolation & Local Client-Side SDK Evaluation
- `auth-scoping-and-analytics-exports` - Namespace-Scoped Auth & Evaluation Telemetry Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b73b8c3faef4e6cfa8b629791383a8d7c4b75d50ae81d30d9449de146aec5d18`)
- Verified `stateRoot`: `sha256-7dbdb0a65710f54418d59822a996322b9d8b51ae166eb1a6b3cd01ca5bf302c4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/flipt-gitops-feature-flags-namespaces-pack/build.mjs
node examples/flipt-gitops-feature-flags-namespaces-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
