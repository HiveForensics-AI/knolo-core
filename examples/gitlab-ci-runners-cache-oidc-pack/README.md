# GitLab CI Autoscaling Runners, OIDC Short-Lived Secrets & DAG Artifact Caching Knowledge Pack

CI/CD engineering practices for GitLab CI id_tokens OIDC cloud auth, protected branches, DAG needs pipelines, and immutable runner cache isolation.

## Included Skills
- `gitlab-ci-oidc-and-protected-variables` - OIDC id_tokens Cloud Auth, Protected/Masked Variables & Runner Tag Isolation
- `gitlab-ci-cache-keys-and-artifacts` - Lockfile-Keyed Pull/Push Caches, Artifact Expiry & DAG needs Optimization
- `gitlab-ci-resource-groups-and-rollouts` - Deployment resource_group Concurrency Locks, Environments & Manual Prod Gates

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e9f3c4dd884c33f618d9a1235cabc5bda1f2374fb67920851f1778883852906a`)
- Verified `stateRoot`: `sha256-364ea2877439d70a601f2e2bb2826a4eb3afdadf92e7ee8749871d9b21cbe6be`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gitlab-ci-runners-cache-oidc-pack/build.mjs
node examples/gitlab-ci-runners-cache-oidc-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
