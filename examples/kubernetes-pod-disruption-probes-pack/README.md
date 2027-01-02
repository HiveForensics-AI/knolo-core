# Kubernetes Probes, PodDisruptionBudgets & Graceful Termination Knowledge Pack

Apache-2.0 Kubernetes workload reliability pack for startup/readiness/liveness probe separation, preStop drain hooks, PDB deadlock avoidance, and QoS resource sizing.

## Included Skills
- `k8s-probes-separation` - Kubernetes Startup, Readiness & Liveness Probe Separation
- `k8s-prestop-graceful-shutdown` - Kubernetes PreStopDrainHook, Endpoint Propagation & terminationGracePeriodSeconds
- `k8s-pdb-topology-qos` - Kubernetes PodDisruptionBudgets, Topology Spread & Guaranteed QoS

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 435733f23d5113f1f04b04a492c69dcabe17c29b954d5e298b7fe70590351f7b`)
- Verified `stateRoot`: `sha256-965139a4af2ff56ae6f27cd6b536db94c317f79ef18511e8fc22e2c3eccfa581`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubernetes-pod-disruption-probes-pack/build.mjs
node examples/kubernetes-pod-disruption-probes-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
