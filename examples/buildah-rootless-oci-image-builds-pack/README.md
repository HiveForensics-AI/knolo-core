# Buildah Rootless Daemonless OCI Image Builds, Overlay Storage & SBOM Signing Knowledge Pack

Original Apache-2.0 engineering runbook covering Buildah unprivileged CI builds, fuse-overlayfs/native overlay storage, multi-arch manifest lists, and digest-pinned pushes.

## Included Skills
- `rootless-ci-storage-and-isolation` - Rootless Buildah CI Storage Drivers & Unprivileged Isolation
- `multi-arch-manifest-lists-and-digests` - Multi-Arch Buildah Manifest Lists & Digest Pinning
- `secret-mounts-and-scratch-cleanup` - Zero-Leak Secret Mounts & Ephemeral Scratch Cleanup

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 52d71c6ed23575d8ea978bfca518cbfa0fdfc3202a8f01e03bf2f5040092a9ef`)
- Verified `stateRoot`: `sha256-f1fe2576e3ab1083952307669afcca96b12fd851a573cf4561b691b99c98dc4b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/buildah-rootless-oci-image-builds-pack/build.mjs
node examples/buildah-rootless-oci-image-builds-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
