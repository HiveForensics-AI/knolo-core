---
name: probes-and-rollout-deadlocks
description: Resolve Kubernetes liveness, readiness, and startup probe failure loops, PodDisruptionBudget node drain deadlocks, and Deployment rollout stalls.
---

# Probes, PodDisruptionBudgets, and Rollout Deadlocks

## Symptoms

- Healthy containers restart periodically under normal load or fail to finish cold startup before kubelet kills them.
- `kubectl drain <node>` hangs with `Cannot evict pod as it would violate the pod's disruption budget`.
- `kubectl rollout status deployment/<name>` stalls until `ProgressDeadlineExceeded` (`progressDeadlineSeconds` default 600s) with `0` unavailable pods or `Insufficient` quota events on the new `ReplicaSet`.

## Probe Separation Rules

Kubernetes provides three distinct health probes; conflating them causes production outages:

- **`startupProbe`**: Protects slow-starting containers (cache warming, schema verification, large JIT compilation). Liveness and readiness probes stay paused until `startupProbe` succeeds. Prefer `startupProbe` (`failureThreshold * periodSeconds` covering worst-case boot time) over a huge `livenessProbe.initialDelaySeconds`.
- **`readinessProbe`**: Controls whether the pod IP is included in `Service` `EndpointSlice` targets. Use it for upstream dependencies or load-shedding signals. Failing readiness removes traffic without restarting the container.
- **`livenessProbe`**: Triggers a container restart (`SIGTERM`, then `SIGKILL` after `terminationGracePeriodSeconds`). Check only in-process deadlock or unrecoverable internal state — never check a shared downstream database or external API inside `livenessProbe`, or a brief database blip will trigger a cluster-wide restart storm.
- **Zero-downtime shutdown race**: Endpoint removal in `kube-proxy` and ingress controllers happens asynchronously alongside `SIGTERM`. Add a `lifecycle.preStop` delay (typically 5 to 10 seconds) and keep `terminationGracePeriodSeconds` greater than the `preStop` delay plus in-flight request drain time.

## PodDisruptionBudget Drain Deadlocks

A `PodDisruptionBudget` (`PDB`) blocks voluntary evictions (`kubectl drain`, cluster autoscaler scale-down, node upgrades) whenever `disruptionsAllowed` equals `0`:

- **Single-replica lock**: `replicas: 1` paired with `minAvailable: 1` or `minAvailable: 100%` permanently sets `ALLOWED DISRUPTIONS` to `0`, wedging every node drain.
- **Unready pod lock**: If `replicas: 3` with `minAvailable: 2` and one pod is already `NotReady`, `disruptionsAllowed` drops to `0` until the unhealthy pod recovers or the PDB allows `unhealthyPodEvictionPolicy: AlwaysAllow` (Kubernetes 1.27+).
- **Safer pattern**: Prefer `maxUnavailable: 1` (or a percentage strictly below 100%) on multi-replica workloads, and omit a strict `minAvailable: 1` PDB on non-HA single-replica deployments.

## Deployment Rollout Stalls

- **`maxUnavailable: 0` plus tight `ResourceQuota`**: With `maxUnavailable: 0` and `maxSurge: 1` (or `25%`), Kubernetes must schedule surge pods before terminating any old pod. If the namespace `ResourceQuota` is full, the new `ReplicaSet` stays at `0` ready and the rollout hangs indefinitely.
- **Stuck revision**: A bad image tag (`ImagePullBackOff`) or failing `readinessProbe` on the surge pod pauses the rollout while old pods remain serving when `maxUnavailable: 0` is configured, preventing total outage but blocking further deploys until rolled back.

## Triage Commands

Check allowed PDB disruptions, inspect Deployment and `ReplicaSet` rollout events, verify `ResourceQuota` surge headroom, or roll back a failing revision:

```bash
kubectl get pdb -n <ns> -o wide
kubectl rollout status deployment/<name> -n <ns>
kubectl describe rs -l app=<name> -n <ns>
kubectl describe resourcequota -n <ns>
kubectl rollout undo deployment/<name> -n <ns>
```

## Remediation and Guardrails

1. Isolate cold-start budgets in `startupProbe`, traffic eligibility in `readinessProbe`, and local process liveness only in `livenessProbe`.
2. Audit `kubectl get pdb -A` before cluster upgrades for any PDB with `ALLOWED DISRUPTIONS = 0`; configure `unhealthyPodEvictionPolicy: AlwaysAllow` where appropriate.
3. Reserve at least one `maxSurge` pod worth of CPU and memory headroom inside every namespace `ResourceQuota` that runs `maxUnavailable: 0` deployments.
