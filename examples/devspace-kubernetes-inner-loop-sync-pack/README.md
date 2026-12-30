# DevSpace Kubernetes Inner-Loop File Sync, Profile Overrides & Ephemeral Preview Envs Knowledge Pack

Original Apache-2.0 engineering runbook covering DevSpace devspace.yaml sync/port-forwarding, profile-based image overrides, and clean purge/reset workflows.

## Included Skills
- `bidirectional-sync-and-exclude-paths` - Fast DevSpace File Sync & Exclude-Path Hygiene
- `profiles-and-production-manifest-reuse` - Single-Source Manifest Reuse via DevSpace Profiles
- `ephemeral-namespaces-and-clean-purge` - Per-Developer Namespace Isolation & Automated Purge Teardown

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c6f3ed22d2e3bdcb7b07131dc62deb59f0278e469a2d19cbd453fda337d4e8ee`)
- Verified `stateRoot`: `sha256-a76f025f8e409278e5456ec201ff58a92a8534e1c9bf5e9104e982e01cbfc90f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/devspace-kubernetes-inner-loop-sync-pack/build.mjs
node examples/devspace-kubernetes-inner-loop-sync-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
