# Kaniko Daemonless Kubernetes Container Builds, Registry Layer Caching & Multi-Stage Hardening Knowledge Pack

Original Apache-2.0 engineering runbook covering Kaniko rootless CI pod execution, --cache-repo layer reuse, --snapshot-mode tuning, and digest-pinned image publishing.

## Included Skills
- `daemonless-ci-isolation-and-digest-output` - Daemonless Pod Isolation & Immutable Digest Output
- `cache-repo-and-snapshot-mode-tuning` - Kaniko Registry Layer Caching & Memory-Safe Snapshotting
- `registry-auth-and-cleanup-safety` - Short-Lived Registry Auth & Multi-Stage Cleanup Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 560b75dc06f72171fdb444a0f81b8cb5590bc22855dd6fde12439bd0e4e83f7b`)
- Verified `stateRoot`: `sha256-a9649cd0c7772d2ac31656f3ed671ef26fb2027203f322a34d6088f54509a4f2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kaniko-daemonless-oci-builds-pack/build.mjs
node examples/kaniko-daemonless-oci-builds-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
