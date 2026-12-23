# Pre-Install Rendering and Policy Auditing (`helm template`)

Auditing a chart's Go templates visually misses conditional branches, subchart defaults, and post-renderer mutations — always audit the exact rendered Kubernetes YAML manifests.

## Mandatory CI verification gate

1. Render offline deterministically: `helm template <release> <chart> --namespace <ns> --kube-version <ver> -f values-prod.yaml > rendered.yaml` (never pass `--dry-run=server` blindly on untrusted third-party charts because `lookup` functions can query live cluster secrets!).
2. Validate rendered YAML against exact Kubernetes API schemas (`kubeconform -strict -kubernetes-version ...`).
3. Scan rendered manifests with policy-as-code (`conftest`/`OPA`, `kyverno`, `polaris`) checking:
   - Every container image inside the rendered YAML is ALSO pinned by `@sha256:` digest (pinning the chart alone does NOT pin mutable image tags referenced inside `values.yaml`!).
   - Zero unexpected `privileged: true`, `hostNetwork: true`, `hostPID: true`, `ClusterRole` wildcards (`*`), or `pre-install`/`post-install` Helm hook jobs running untrusted containers.
