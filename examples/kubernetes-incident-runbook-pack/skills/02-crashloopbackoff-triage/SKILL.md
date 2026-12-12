---
name: crashloopbackoff-triage
description: Triage Kubernetes CrashLoopBackOff, Init:CrashLoopBackOff, container exit codes, previous logs, and ConfigMap or Secret mount failures.
---

# CrashLoopBackOff and Container Exit Triage

## Symptoms

- Pod enters `CrashLoopBackOff` or `Init:CrashLoopBackOff` with an increasing restart counter.
- Kubelet applies exponential restart backoff (`10s`, `20s`, `40s`, `80s`, `160s`, capped at `300s`) and resets the timer only after the container stays running cleanly for 10 minutes.
- Pod stalls before process startup in `CreateContainerConfigError` or `CreateContainerError`.

## Exit Code Reference

| Exit Code | Signal / Meaning       | Primary Kubernetes Cause                                                                              |
| --------- | ---------------------- | ----------------------------------------------------------------------------------------------------- |
| `1`       | Application error      | Unhandled exception, invalid CLI flag, missing env var, or failed startup check                       |
| `126`     | Cannot invoke command  | Entrypoint lacks execute permission (`chmod +x`) or wrong CPU architecture (`arm64`/`amd64`)          |
| `127`     | Command not found      | Binary missing from `PATH`, wrong `command`/`args` override, or musl vs glibc dynamic linker mismatch |
| `137`     | `SIGKILL` (`128 + 9`)  | Cgroup `OOMKilled`, liveness probe kill after grace period, or node eviction                          |
| `139`     | `SIGSEGV` (`128 + 11`) | Native segmentation fault or incompatible shared library                                              |
| `143`     | `SIGTERM` (`128 + 15`) | Graceful shutdown triggered by rollout, preemption, or liveness probe failure                         |

## Init-Container Sequencing and Mount Failures

- **Init-container gating**: Kubernetes executes `initContainers` strictly in declaration order. A failing init container blocks every subsequent init container and all main containers (`Init:Error` or `Init:CrashLoopBackOff`). Check each init container individually with `-c <init-name>`.
- **`CreateContainerConfigError`**: Kubelet could not resolve a referenced `ConfigMap`, `Secret`, or specific `key` in `envFrom` / `valueFrom` before starting the container. Verify the object exists in the same namespace and check whether `optional: true` is appropriate for non-critical settings.
- **`CreateContainerError`**: Container runtime failed to create the process — commonly a missing `command` entrypoint, non-root `runAsUser` lacking permissions on a mounted volume, or `readOnlyRootFilesystem: true` when the app tries to write to `/tmp` or `/var/run` without a writable `emptyDir` mount.

## Triage Commands

Fetch logs from the previous crashed container (or init container), verify exit codes and mount errors, or clone the pod with `kubectl debug` for safe live inspection:

```bash
kubectl logs <pod> -n <ns> -c <container> --previous --tail=200
kubectl logs <pod> -n <ns> -c <init-container> --previous
kubectl describe pod <pod> -n <ns>
kubectl debug <pod> -n <ns> -it --copy-to=<pod>-debug --container=<container> -- /bin/sh
```

## Remediation and Guardrails

1. Keep `command` and `args` aligned with the image's `ENTRYPOINT`; specifying `command` in a Pod spec replaces the image `ENTRYPOINT` completely.
2. When enforcing `securityContext.readOnlyRootFilesystem: true`, mount explicit `emptyDir` volumes on `/tmp` and any runtime PID/cache directory with bounded `sizeLimit`.
3. For `126` and `127` failures on multi-arch clusters, verify the image manifest digest matches the node `kubernetes.io/arch` label and inspect dynamic library dependencies (`ldd` or static builds for scratch/distroless images).
4. Make init-container dependency checks bounded with clear stderr diagnostics so `kubectl logs --previous` identifies the exact blocked dependency on the first look.
