# Garden.io Kubernetes Dev/CI Dependency Graph, Remote Sync, Build Caching & Ephemeral PR Environments Pack

Original Apache-2.0 engineering runbook covering Garden action DAG graphs, version-hashed build/test caching, ephemeral preview namespaces, and cluster-buildkit scaling.

## Included Skills
- `action-dag-version-hashing-and-test-caching` - Declarative Action DAGs & Content-Hashed Test Caching
- `ephemeral-pr-namespaces-and-ttl-cleanup` - Ephemeral PR Preview Namespaces & Automated Cleanup
- `sync-mode-and-secret-injection-hygiene` - Dev-Only Sync Mode & Safe Runtime Secret Management

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b2c167fd646c632dfb9ef3c5c9cf6e0f957633a482caeaaea467bf0dd5658c9d`)
- Verified `stateRoot`: `sha256-e26bf4611ae7d6ae84d33bb6a8b24e06e376f654dd24b28d3ce5d76b7cef4de0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/garden-dev-kubernetes-inner-loop-pipelines-pack/build.mjs
node examples/garden-dev-kubernetes-inner-loop-pipelines-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
