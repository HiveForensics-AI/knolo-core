---
name: k8s-prestop-graceful-shutdown
description: Eliminating 502s during rolling deploys with PreStopDrainHook sleep windows and aligned terminationGracePeriodSeconds.
---

# Kubernetes PreStopDrainHook, Endpoint Propagation & terminationGracePeriodSeconds

## Zero-502 Pod Termination
- Pod deletion sends `SIGTERM` in parallel with asynchronous EndpointSlice/iptables/Envoy removal: without a PreStopDrainHook (`lifecycle.preStop.exec` sleeping 5-10s while continuing to serve existing traffic), kube-proxy/ingress can route fresh requests to a container that already closed its listener.
- Ensure `terminationGracePeriodSeconds` strictly exceeds `preStop` delay plus worst-case in-flight request drain duration.
