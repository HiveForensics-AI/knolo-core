---
name: metallb-bgp-ecmp-vs-layer2-tradeoffs
description: Scale bare-metal Kubernetes LoadBalancer Services cleanly with MetalLB BGP+BFD ECMP instead of single-speaker Layer-2 ARP failover.
---
# MetalLB BGP ECMP vs Layer-2 Mode

## Mode Selection
- Prefer **BGP mode** (FRR backend) paired with `BFDProfile` over **Layer-2 mode** in production `metallb` clusters whenever top-of-rack routers support BGP—Layer-2 funnels all VIP ingress through a single elected speaker node and relies on slower ARP cache invalidation on failure, whereas BGP spreads traffic across nodes via ECMP and converges in <1s with BFD.
- If Layer-2 is unavoidable on flat switches, restrict `L2Advertisement` `nodeSelectors` to dedicated edge/ingress nodes so control-plane nodes never attract bulk client traffic.
- Remember that Kubernetes `kube-proxy` in IPVS mode requires `strictARP: true` for MetalLB L2 mode to work cleanly.
