---
name: oci-artifacts-and-helm-remediation
description: Decouple cluster sync from Git availability and auto-heal failed charts.
---
# Immutable OCI Artifact Sources & HelmRelease Rollback Guards

## Operational Guidance
- Publish verified manifests as signed OCI artifacts (OCIRepository with Cosign verification) and configure HelmRelease upgrade.remediation.remediateLastFailure: true.
- Alert on gotk_reconcile_condition False statuses so silent reconciliation stalls are caught immediately.
