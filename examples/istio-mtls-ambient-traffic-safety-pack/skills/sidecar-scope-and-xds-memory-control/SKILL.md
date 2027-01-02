# Bounding Sidecar xDS Config & Envoy Memory

## Preventing Control-Plane & Proxy Bloat
- By default every Envoy sidecar receives cluster/route configs for every Kubernetes Service in the entire cluster. Define namespace-level `Sidecar` resources with explicit `egress.hosts` (`./*`, `istio-system/*`, plus actual dependencies) to cut Envoy RAM and istiod xDS push CPU by 50–80%.
- Configure `holdApplicationUntilProxyStarts: true` in `MeshConfig` so application init/startup probes never fail racing against sidecar readiness.
- Pin explicit `protocolSelection` via standard Kubernetes `appProtocol` (`http`, `grpc`, `tcp`, `tls`) on every Service port so Envoy never mis-sniffs server-first protocols like MySQL or SMTP.\n