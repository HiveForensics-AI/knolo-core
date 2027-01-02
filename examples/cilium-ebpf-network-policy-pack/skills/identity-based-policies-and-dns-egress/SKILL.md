# Identity-Based L3/L4/L7 Policies & toFQDNs Hygiene

## Zero-Trust Egress Without Breaking CoreDNS
- Always explicitly allow egress to `kube-system/k8s-app=kube-dns` on UDP/TCP 53 with `rules.dns: [{ matchPattern: "*" }]` when attaching `toFQDNs` rules in a `CiliumNetworkPolicy`; Cilium's DNS proxy must observe responses to populate IP-to-FQDN caches.
- Keep policy selectors anchored on low-cardinality stable labels (app, team, tier) rather than high-churn pod-unique labels (build SHA, timestamp), which explode Cilium Security Identity counts in etcd/CRD store.
- Test new deny-default policies in `policyAuditMode` or inspect live dropped flows via `hubble observe --verdict DROPPED` before enforcing in production.\n