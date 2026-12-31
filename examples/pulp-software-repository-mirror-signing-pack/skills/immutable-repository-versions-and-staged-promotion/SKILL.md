---
name: immutable-repository-versions-and-staged-promotion
description: Promote exact Pulp 3 RepositoryVersion snapshots across dev, staging, and prod Distributions.
---
# Immutable Pulp RepositoryVersions & Deterministic Promotion

## Operational Guidance
- Sync upstream RPM/DEB/PyPI/OCI remotes into a staging repository and promote the exact verified RepositoryVersion + Publication pointer to production Distributions rather than re-syncing upstream directly into prod.
- Use policy: on_demand for large upstream mirrors to minimize storage footprint while switching critical golden-image repositories to policy: immediate for full air-gapped durability.
