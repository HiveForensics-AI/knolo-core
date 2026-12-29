# Verifying CNI Enforcement and Negative Connectivity Tests

Kubernetes accepts and stores `NetworkPolicy` YAML resources via the API server EVEN WHEN the installed CNI plugin ignores them completely (for example default Flannel or unmanaged bridge plugins)!

## Confirming enforcement empirically

- Verify your cluster runs a policy-enforcing CNI (Cilium, Calico, Antrea, kube-router, AWS VPC CNI Network Policy Agent, or Azure NPM) AND confirm `NetworkPolicy` enforcement is actively enabled in CNI flags.
- Never trust `kubectl apply` alone as proof of segmentation: run automated canary tests from an unprivileged test pod confirming BOTH:
  1. Positive path: allowed peer reaches target `targetPort` cleanly.
  2. Negative path: unapproved pod gets deterministic timeout/drop on target pod IP AND cannot reach `169.254.169.254` or unauthorized namespaces.
- Remember kubelet HTTP/TCP liveness and readiness probes originate from the host node IP; verify your CNI's node-local probe handling so strict ingress policies do not accidentally fail pod health checks!
