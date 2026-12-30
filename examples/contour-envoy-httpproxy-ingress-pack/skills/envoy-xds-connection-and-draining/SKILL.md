---
name: envoy-xds-connection-and-draining
description: Configure Contour gRPC xDS certificates, Envoy graceful draining, and externalTrafficPolicy Local.
---
# xDS Snapshot Stability & Zero-Drop Envoy Pod Draining

## Operational Guidance
- Pair Envoy DaemonSet or Deployment pods with preStop calls to contour envoy shutdown-manager (--drain-delay-seconds=15) so load balancers stop sending traffic before Envoy closes active HTTP/2 streams.
- Rotate Contour-to-Envoy xDS mTLS certificates via cert-manager (contourcert/envoycert) and alert when contour_xds_server_connections drops below ready Envoy pod replicas.
