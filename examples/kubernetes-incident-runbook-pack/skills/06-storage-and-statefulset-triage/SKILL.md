---
name: storage-and-statefulset-triage
description: Resolve Kubernetes PersistentVolumeClaim Pending states, ReadWriteOnce Multi-Attach errors, StatefulSet OrderedReady rollout stalls, and safe Terminating pod recovery.
---

# Storage, Multi-Attach, and StatefulSet Triage

## Symptoms

- `PersistentVolumeClaim` (`PVC`) remains `Pending` and pods fail to schedule with `pod has unbound immediate PersistentVolumeClaims`.
- Replacement pod hangs in `ContainerCreating` with `FailedAttachVolume` and `Multi-Attach error for volume ... Volume is already exclusively attached to one node and can't be attached to another`.
- `StatefulSet` rollout stops progressing after a single ordinal pod (`app-2`) fails to become `Ready`, or a pod remains stuck in `Terminating` after an abrupt node crash.

## PVC Binding and `ReadWriteOnce` Multi-Attach Mechanics

- **`WaitForFirstConsumer` vs `Immediate`**: StorageClasses with `volumeBindingMode: WaitForFirstConsumer` keep a PVC in `Pending` intentionally until a pod referencing it is scheduled so the CSI driver provisions the volume in the pod's availability zone. With `Immediate`, a PV can be provisioned in zone A while the pod has affinity or capacity only in zone B, causing permanent `FailedScheduling` (`volume node affinity conflict`).
- **`Multi-Attach` on `ReadWriteOnce` (`RWO`) Deployments**: A `Deployment` using default `RollingUpdate` (`maxSurge: 25%`) starts the new pod before terminating the old pod. If the new pod lands on a different node, the CSI driver rejects attachment because the `RWO` block volume is still mounted on the old node. Deployments backed by an `RWO` PVC must use `strategy.type: Recreate` (or migrate to a `StatefulSet` with per-ordinal `volumeClaimTemplates`).
- **Node crash detach delay**: When a node loses network connectivity abruptly, the attach-detach controller waits for the node lease timeout and force-detach grace period (~6 minutes) before releasing the `VolumeAttachment`.

## StatefulSet Rollout Stalls and Fencing Safety

- **`OrderedReady` blocking**: Under the default `podManagementPolicy: OrderedReady` and `updateStrategy.type: RollingUpdate`, the StatefulSet controller updates pods in reverse ordinal order (`N-1` down to `0`) and refuses to advance until the current ordinal is `Running` and `Ready`. A broken config on the highest ordinal halts the entire rollout; fix the manifest or revert the template and manually delete the broken ordinal pod if its spec is wedged.
- **Canary `partition` trap**: Check `spec.updateStrategy.rollingUpdate.partition`. Any pod with ordinal strictly below `partition` will never receive the new template until `partition` is lowered back to `0`.
- **Never blind force-delete StatefulSet pods**: Running `kubectl delete pod <pod> --grace-period=0 --force` removes the API object without terminating the process on an unreachable node. If the old node is still alive and writing to shared storage, the replacement pod with the same ordinal identity can cause split-brain data corruption. Verify the old node is shut down or fenced (or confirm `VolumeAttachment` is cleared) before force-deleting.

## Triage Commands

Inspect PVC binding mode and CSI provisioner events, trace active `VolumeAttachment` locks during `Multi-Attach` failures, and verify StatefulSet update strategy and partition state:

```bash
kubectl describe pvc <pvc> -n <ns>
kubectl get storageclass -o custom-columns='NAME:.metadata.name,PROVISIONER:.provisioner,BINDING:.volumeBindingMode'
kubectl get volumeattachments -o custom-columns='NAME:.metadata.name,PV:.spec.source.persistentVolumeName,NODE:.spec.nodeName,ATTACHED:.status.attached'
kubectl get statefulset <name> -n <ns> -o jsonpath='{.spec.updateStrategy}{"\n"}{.status}{"\n"}'
```

## Remediation and Guardrails

1. Default zonal block `StorageClass` objects to `volumeBindingMode: WaitForFirstConsumer` to prevent cross-zone volume affinity deadlocks.
2. Enforce `strategy.type: Recreate` on any single-replica `Deployment` that mounts a `ReadWriteOnce` PVC, or use a `StatefulSet` with per-pod `volumeClaimTemplates`.
3. Before force-deleting any `Terminating` `StatefulSet` pod on a `NotReady` node, confirm the underlying VM/host is powered off or fenced and check `kubectl get volumeattachments` so two writers never mount the same block volume concurrently.
