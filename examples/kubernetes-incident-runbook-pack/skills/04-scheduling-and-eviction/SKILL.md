---
name: scheduling-and-eviction
description: Diagnose Kubernetes FailedScheduling, node taints and tolerations, topologySpreadConstraints skew blocks, ephemeral-storage eviction, and PriorityClass preemption.
---

# Scheduling Failures and Node-Pressure Eviction

## Symptoms

- Pods stay in `Pending` with `Warning FailedScheduling` events citing insufficient CPU/memory, untolerated taints, node affinity mismatches, or topology spread skew.
- Running pods transition to `Failed` with `Reason: Evicted` and messages referencing `ephemeral-storage`, `DiskPressure`, or `MemoryPressure`.
- Lower-priority workloads unexpectedly terminate with `Preempted by ...` during traffic bursts or node loss.

## Scheduler Predicates, Taints, and Topology Spread

- **Reading `FailedScheduling` summaries**: `kube-scheduler` aggregates rejection counts across nodes (for example `0/12 nodes are available: 3 node(s) had untolerated taint, 5 Insufficient cpu, 4 didn't match pod topology spread constraints`). Always address the dominant predicate rather than blindly scaling node count.
- **Taints and tolerations**:
  - `NoSchedule`: blocks new pod placement unless tolerated.
  - `PreferNoSchedule`: soft preference; scheduler avoids the node if alternatives exist.
  - `NoExecute`: blocks new pods and immediately evicts existing pods without a matching toleration (or evicts after `tolerationSeconds` expires). Default system tolerations for `node.kubernetes.io/not-ready` and `node.kubernetes.io/unreachable` use `300s`.
- **`topologySpreadConstraints`**: Setting `whenUnsatisfiable: DoNotSchedule` with `maxSkew: 1` across `topology.kubernetes.io/zone` refuses to schedule pods if one zone is cordoned or out of capacity. Verify `minDomains`, `nodeTaintsPolicy`, and `matchLabelKeys` (using `pod-template-hash` prevents old and new Deployment revisions from distorting skew counts during rollouts). Use `ScheduleAnyway` when availability outweighs strict zone balance.

## Kubelet Eviction Thresholds and QoS Order

Kubelet monitors node resources and initiates eviction when `evictionHard` thresholds are crossed (common defaults: `memory.available<100Mi`, `nodefs.available<10%`, `imagefs.available<15%`, `nodefs.inodesFree<5%`):

- **Per-pod `ephemeral-storage` eviction**: Even when the node disk is healthy, kubelet evicts a pod whose combined writable container layer, container logs, and disk-backed `emptyDir` exceed its `resources.limits.ephemeral-storage`.
- **QoS eviction priority**: Under `MemoryPressure`, kubelet ranks pods by usage above request and QoS class — `BestEffort` (no requests/limits) first, then `Burstable` (requests < limits), and `Guaranteed` (requests == limits for every container) last, unless a `PriorityClass` overrides ordering.
- **`PriorityClass` preemption**: High-priority pods (`priorityClassName`) with `preemptionPolicy: PreemptLowerPriority` can evict lower-priority pods to make room. Non-critical batch jobs should use a low-value `PriorityClass` with `preemptionPolicy: Never` so they wait in the queue instead of evicting peers.

## Triage Commands

Inspect exact scheduler predicate failures on pending pods, list node taints and pressure conditions, and surface evicted pod reasons:

```bash
kubectl describe pod <pod> -n <ns>
kubectl get nodes -o custom-columns='NAME:.metadata.name,TAINTS:.spec.taints[*].key,READY:.status.conditions[?(@.type=="Ready")].status'
kubectl describe node <node> | grep -A 8 -E 'Conditions:|Allocated resources:'
kubectl get pods -n <ns> --field-selector=status.phase=Failed -o custom-columns='NAME:.metadata.name,REASON:.status.reason,MESSAGE:.status.message'
```

## Remediation and Guardrails

1. Add `matchLabelKeys: [pod-template-hash]` to `topologySpreadConstraints` on Deployments so rolling updates calculate skew per revision.
2. Configure explicit `requests.ephemeral-storage` and `limits.ephemeral-storage`, and rotate or stream application logs to stdout instead of writing unbounded files inside the container filesystem.
3. Assign explicit `PriorityClass` tiers (`system-critical`, `prod-serving`, `batch-best-effort`) with `preemptionPolicy: Never` on batch tiers so retries cannot destabilize serving pods.
4. Keep cluster autoscaler node group labels and taints synchronized with workload `nodeSelector` and `tolerations`.
