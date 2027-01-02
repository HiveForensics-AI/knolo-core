# Harbor OCI Registry Pull-Through Cache, Cosign Policy Gates & Garbage Collection Knowledge Pack

Enterprise container registry operations for Harbor proxy-cache rate-limit shielding, Cosign/Trivy deployment security policies, immutable tags, and scheduled GC.

## Included Skills
- `harbor-immutable-tags-and-cosign-gates` - Tag Immutability Rules, Cosign Signature Verification & CVE Severity Prevention
- `harbor-proxy-cache-and-replication` - Docker Hub/GHCR Proxy Cache, Cross-Region Replication & Avoiding Rate Limits
- `harbor-retention-and-garbage-collection` - Tag Retention Policies, Online Garbage Collection & Deleting Untagged Manifests

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 78f1568ba4fa0b823bf4c73b6c7925aed7bfd90ba00a2b767f99850262546d74`)
- Verified `stateRoot`: `sha256-69c231aed4f604ef2f251cd78dc77b75d2541bed529fa0f3c6432f4da690c25e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/harbor-oci-registry-replication-pack/build.mjs
node examples/harbor-oci-registry-replication-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
