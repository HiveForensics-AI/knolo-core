# Skopeo & ORAS Air-Gapped OCI Image Promotion, Multi-Arch Digest Copying & Artifact Attachments Knowledge Pack

Original Apache-2.0 engineering runbook covering Skopeo daemonless registry-to-registry mirroring, digest preservation across multi-arch indexes, and ORAS SBOM/policy attachments.

## Included Skills
- `daemonless-digest-preserving-promotion` - Daemonless Multi-Arch Promotion with Preserved Digests
- `airgapped-sync-and-oci-archives` - Declarative Air-Gapped Sync Manifests & OCI Layout Transfers
- `oras-oci-artifact-and-sbom-referrers` - ORAS OCI 1.1 Artifact Packaging & Referrer Attachments

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5b66001884ae7ca5a5a2581a03bc3b135e6b9eebe5a48a6cdbbfdb8e6bc23a1a`)
- Verified `stateRoot`: `sha256-4614a34f688aa1b6192eaab9f6ea7eecb3e40bc2d94de2d1ffa908d173156794`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/skopeo-oras-oci-artifact-promotion-pack/build.mjs
node examples/skopeo-oras-oci-artifact-promotion-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
