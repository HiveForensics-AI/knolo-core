# Default-Deny Baselines and Additive Policy Semantics

By default in Kubernetes, every pod can reach every other pod in every namespace plus external endpoints. A pod becomes isolated ONLY once at least one `NetworkPolicy` selects it for a given `policyTypes` direction (`Ingress` or `Egress`).

## Starting from an explicit default-deny namespace floor

- Deploy a namespace-wide baseline policy selecting all pods (`podSelector: {}`) with `policyTypes: ["Ingress", "Egress"]` and empty `ingress: []` / `egress: []` rules, then layer narrow allow policies per workload.
- Remember `NetworkPolicy` rules are strictly **additive** (logical OR across all matching policies in the namespace): you CANNOT write a `NetworkPolicy` that subtracts or denies a flow allowed by another `NetworkPolicy`!
- Always specify `policyTypes` explicitly (`Ingress`, `Egress`, or both); omitting `policyTypes` causes Kubernetes to infer `Egress` ONLY if an `egress:` key is present, silently leaving egress completely open when you only wrote `ingress:` rules.
