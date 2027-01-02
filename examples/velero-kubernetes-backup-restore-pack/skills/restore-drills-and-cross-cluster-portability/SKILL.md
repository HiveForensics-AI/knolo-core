# Automated Restore Drills & Cross-Cluster Portability

## Proving RestoreDrillParity Before Incidents
An untested Velero backup is not a recovery plan (`RestoreDrillParity`).
- Schedule automated weekly restore drills into an isolated staging cluster or ephemeral namespace (`--namespace-mappings prod:dr-verify`) and assert `velero restore describe` completes with `Phase: Completed`, `Errors: 0`, and live application readiness probes passing.
- Configure `StorageClass` mapping ConfigMaps (`velero.io/change-storage-class`) when restoring across regions or cloud accounts whose storage class names differ.
- Exclude cluster-specific auto-generated resources (`events`, `nodes`, ephemeral `endpointslices`, and admission controller webhooks) when migrating across Kubernetes minor versions.\n