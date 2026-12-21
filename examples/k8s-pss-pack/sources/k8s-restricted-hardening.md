# Hardening a workload to the restricted profile

This note is an original summary of the practical steps and the common rejection
messages when moving a workload from `baseline` to `restricted`.

## A minimal restricted pod

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: demo
spec:
  securityContext:
    runAsNonRoot: true
    runAsUser: 10001
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: app
      image: example/app@sha256:...
      securityContext:
        allowPrivilegeEscalation: false
        capabilities:
          drop: ["ALL"]
        readOnlyRootFilesystem: true
      resources:
        limits:
          cpu: "500m"
          memory: "256Mi"
```

## Common rejections and fixes

| Message | Fix |
| --- | --- |
| `allowPrivilegeEscalation != false` | Set it to false on every container, including init containers |
| `runAsNonRoot != true` | Set it at pod or container level; ensure the image has a non-root user |
| `capabilities.drop does not include ALL` | Drop `ALL`, add back only what is needed |
| `seccompProfile must be RuntimeDefault or Localhost` | Set it explicitly; the runtime default is not assumed |
| `hostPort` is not allowed | Use a Service instead |
| `volume type` not allowed | Use `emptyDir`, `projected`, `configMap`, `secret`, or a PVC |
| `privileged` / `hostPath` | Remove it; use a device plugin or an init container with a narrow role |

## Practical notes

- `runAsUser` matters: `runAsNonRoot: true` fails if the image's USER is root or numeric 0.
- Init containers and ephemeral containers are checked too.
- `readOnlyRootFilesystem` is not required by the profile but is good defense; mount
  `emptyDir` for writable paths.
- Resource limits are not part of PSS, but a namespace `LimitRange` and `ResourceQuota`
  prevent one pod from exhausting a node.
- Test with `kubectl label --dry-run=server` or a `kubectl apply --dry-run=server` in a
  namespace labeled `restricted`.
