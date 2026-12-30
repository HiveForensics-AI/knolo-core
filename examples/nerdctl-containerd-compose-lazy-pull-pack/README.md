# containerd nerdctl Rootless CLI, Stargz/eStargz Lazy Pulling & Cosign Verification Knowledge Pack

Original Apache-2.0 engineering runbook covering nerdctl namespace isolation (k8s.io), eStargz lazy image pulling, BuildKit integration, and image encryption/verification.

## Included Skills
- `k8s-namespace-inspection-and-isolation` - Read-Only k8s.io Namespace Diagnostics & Isolation
- `estargz-lazy-pulling-for-large-images` - eStargz Lazy Image Pulling & Snapshotter Alignment
- `cosign-verify-and-ipfs-encryption` - Native Cosign Signature Verification & Image Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e6bdd6dafbf5d015778cb9e4354935ce757daa5321e8fae2d55a0bccf0d9bb08`)
- Verified `stateRoot`: `sha256-be668e5a314e9ac66c032b92a8fd1ab53ed0bc99f5f385772f2ce847c8548377`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nerdctl-containerd-compose-lazy-pull-pack/build.mjs
node examples/nerdctl-containerd-compose-lazy-pull-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
