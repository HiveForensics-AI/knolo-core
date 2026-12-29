# Helm Release Storage Security and Safe Upgrade Flags

By default, Helm stores the entire rendered manifest AND merged `values.yaml` inside Kubernetes `Secret` objects (`sh.helm.release.v1.<name>.v<N>`) in the release namespace!

## Secret hygiene and RBAC

- Never pass raw plaintext production passwords or API keys via `--set secret=...` or committed `values.yaml` (they end up inside Helm release Secrets and shell/CI logs); inject runtime secrets via External Secrets Operator, CSI Secrets Store Driver, or SealedSecrets/SOPS references instead.
- Restrict `get`/`list` access on `sh.helm.release.v1.*` Secrets via namespace RBAC and limit release history retention (`--history-max 10`) so stale credentials or giant manifests do not bloat etcd.

## Safe upgrades and CRD caveat

- Pass `--atomic --timeout 5m` (or `--wait --rollback-on-failure` depending on deployment strategy) so broken rollouts roll back automatically rather than leaving half-updated Deployments stuck.
- Remember Helm deliberately does NOT upgrade or delete CRDs stored under a chart's `crds/` directory on `helm upgrade` or `helm uninstall` — manage breaking CRD upgrades explicitly through a dedicated pre-upgrade job or separate CRD chart!
