# Node Attestation and Workload Selector Hardening

SPIRE issues SVIDs based on kernel/platform selectors observed during node and workload attestation. Weak selectors allow lateral identity spoofing on shared hosts.

## Node attestation hygiene

- Use platform-rooted node attestors (`aws_iid`, `gcp_iit`, `azure_msi`, `k8s_psat`, `tpm_devid`, or `x509pop`) rather than static `join_token` in production clusters; bind `k8s_psat` to projected service-account tokens with tight audience and short expiry.
- Keep SPIRE Agent UNIX sockets (`agent.sock`) mounted read-only into workload pods with hostPath/CSI driver isolation (`spiffe-csi-driver`) rather than exposing the agent's data directory (`keys.json`, `agent_svid.der`).

## Selecting durable, unspoofable workload selectors

- On Kubernetes (`k8s` workload attestor), combine namespace + service account + container/pod constraints (`k8s:ns:payments`, `k8s:sa:ledger-api`); avoid matching solely on mutable pod labels that any namespace editor can apply.
- On bare-metal/VM hosts (`unix` attestor), combine `unix:uid`, `unix:gid`, and `unix:sha256` (binary digest) or `unix:path` on root-owned immutable paths — never rely on easily spoofed environment variables or user-writable binary paths.
