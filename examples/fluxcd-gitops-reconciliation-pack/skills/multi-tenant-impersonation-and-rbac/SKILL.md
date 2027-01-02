# Flux CD Multi-Tenant ServiceAccountImpersonation & Isolation

## Closing Cross-Namespace Privilege Escalation
By default, `kustomize-controller` and `helm-controller` hold cluster-admin rights. In multi-tenant clusters, omitting `spec.serviceAccountName` lets any tenant Git repo apply cluster-wide resources.
- Enable `--no-cross-namespace-refs=true` and `--default-service-account=default` on Flux controllers, and mandate `spec.serviceAccountName` (`ServiceAccountImpersonation`) on every tenant `Kustomization` and `HelmRelease` bound to a namespace-scoped `Role`.
- Pin `GitRepository` verification to GPG or Sigstore commit signatures (`spec.verify`) on production release branches.\n