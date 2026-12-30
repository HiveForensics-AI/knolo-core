# Carvel kapp, ytt & kbld Deterministic Kubernetes Packaging, Digest Pinning & Safe Diffs Knowledge Pack

Original Apache-2.0 engineering runbook covering Carvel ytt Starlark YAML templating, kbld immutable digest resolution, kapp change-group ordering, and kapp-controller GitOps.

## Included Skills
- `ytt-structural-templating-and-schemas` - Carvel ytt Structural Overlays & Typed Data-Value Schemas
- `kbld-digest-pinning-and-imgpkg-bundles` - Immutable Digest Resolution with kbld & imgpkg Bundles
- `kapp-diff-ordering-and-wait-rules` - Deterministic kapp Diff Previews & Change-Group Ordering

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bee64806f18541adea15d359494c30846b713e2b9dd70d38604b8d8262704d61`)
- Verified `stateRoot`: `sha256-fbe8fc8adcd772be6c216b4d32a2e27a6c7aeb70c1366e3b4d1760c9bcc750fc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/carvel-kapp-ytt-kbld-gitops-pack/build.mjs
node examples/carvel-kapp-ytt-kbld-gitops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
