---
name: etcd-ha-cluster-and-mtls-agent-transport
description: Run 3-node Sensu Go backend etcd clusters on SSDs and require mTLS certificates for sensu-agent WebSockets.
---
# Sensu Go 3-Node Etcd HA & mTLS Agent Transport

## Operational Guidance
- Deploy 3 Sensu Go backends with dedicated SSD-backed etcd storage and scheduled etcdctl snapshot backups, monitoring etcd leader elections and DB size quota.
- Enable TLS on backend WebSocket listeners (agent-port 8081) with client certificate authentication and namespace-scoped RBAC credentials so compromised agents cannot read other teams' secrets.
