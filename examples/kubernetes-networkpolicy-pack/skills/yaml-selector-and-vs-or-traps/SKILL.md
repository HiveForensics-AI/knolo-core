# The YAML Dash Trap: `AND` vs `OR` in `from` / `to` Peers

A single misplaced `-` hyphen inside a `NetworkPolicy` `from:` or `to:` block silently widens an intended single-service allow rule into allowing EVERY pod in the entire namespace OR EVERY pod in the cluster!

## Exact structural distinction

- **AND (single list item — BOTH selectors must match)**:
  ```yaml
  from:
    - namespaceSelector:
        matchLabels:
          kubernetes.io/metadata.name: ingress-nginx
      podSelector:
        matchLabels:
          app: controller
  ```
  Allows ONLY `app: controller` pods INSIDE namespace `ingress-nginx`.
- **OR (two separate `-` list items — EITHER selector matches!)**:
  ```yaml
  from:
    - namespaceSelector:
        matchLabels:
          kubernetes.io/metadata.name: ingress-nginx
    - podSelector:
        matchLabels:
          app: controller
  ```
  Allows **ALL pods in `ingress-nginx`** PLUS **all `app: controller` pods in the local namespace**!
- Always use the Kubernetes-managed immutable label `kubernetes.io/metadata.name` (Kubernetes 1.21+) for namespace matching instead of custom mutable labels that namespace editors might spoof or omit.
