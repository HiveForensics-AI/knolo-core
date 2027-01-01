---
name: observe-only-adoption-and-deletion-guards
description: Import live cloud resources without accidental destructive reconciliation.
---
# Observe-Only Resource Adoption & DeletionPolicy Orphan Safety

## Operational Guidance
- Adopt existing production RDS/S3 infrastructure into Crossplane using Observe managementPolicies first, verifying zero spec diff before enabling Update, and keeping deletionPolicy Orphan on stateful data stores.
- Use Composition Functions with unit tests via crossplane beta render in CI before publishing new XRD revisions.
