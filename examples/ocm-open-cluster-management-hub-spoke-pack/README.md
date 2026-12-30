# CNCF Open Cluster Management (OCM) Hub-Spoke Placement, ManifestWork & Add-On Governance Knowledge Pack

Original Apache-2.0 engineering runbook covering OCM Hub-Spoke Klusterlet pull registration, ManagedClusterSet RBAC, Placement scheduling, and ManifestWork health feedback.

## Included Skills
- `hub-spoke-klusterlet-pull-registration` - OCM Hub-Spoke Pull Registration & Klusterlet Certificate Hygiene
- `placement-scoring-and-manifestwork-feedback` - Dynamic Placement Scoring & ManifestWork Status Feedback
- `addon-framework-and-delete-options` - ManagedClusterAddOn Lifecycle & Safe ManifestWork Deletion

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 527962c03e8e39ae8882420ddedaf63480f47c87df8d26b07eee9f12767954f8`)
- Verified `stateRoot`: `sha256-b58883af07c74400602c18c8c3d7dd6d52d6423329966ac969956bc0154e4f71`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ocm-open-cluster-management-hub-spoke-pack/build.mjs
node examples/ocm-open-cluster-management-hub-spoke-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
