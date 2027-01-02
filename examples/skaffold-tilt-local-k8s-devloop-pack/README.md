# Skaffold & Tilt Local Kubernetes Dev Loops, File Sync & Production Context Guards Knowledge Pack

Kubernetes developer-experience engineering for Skaffold/Tilt fast file-sync loops, kube-context safety guards, local kind/k3d registries, and prod-manifest parity.

## Included Skills
- `skaffold-tilt-context-guards-and-parity` - Strict Local kube-context Allowlists, Kustomize Dev Overlays & Preventing Prod Accidents
- `skaffold-tilt-file-sync-and-local-registry` - Hot File-Sync (sync.infer / live_update), Local OCI Registries & Build Cache Hygiene
- `skaffold-tilt-port-forward-and-ci-profiles` - Deterministic Port Forwards, Resource Groups & CI skaffold build/deploy Profiles

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 02963cbecad6bf1bed6decfc7333447be5e6f3232bb2f5e8c269eae8dd0bf77e`)
- Verified `stateRoot`: `sha256-d5ea791b2694f26ac1ecd146887a3959f88a9cefc867bc6962df54c7250f99a7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/skaffold-tilt-local-k8s-devloop-pack/build.mjs
node examples/skaffold-tilt-local-k8s-devloop-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
