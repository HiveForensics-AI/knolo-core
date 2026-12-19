# Kubernetes Pod Security Standards

Kubernetes defines three Pod Security Standards (PSS) profiles, enforced by the
Pod Security Admission (PSA) controller through namespace labels. This note is an
original summary of the Kubernetes PSS documentation.

## The three profiles

| Profile | Intent |
| --- | --- |
| `privileged` | Unrestricted; for system and infrastructure workloads |
| `baseline` | Minimally restrictive; blocks known privilege escalations |
| `restricted` | Heavily restricted; current pod and container hardening |

Each profile has a version (`v1.25` ... `latest`) and can be applied in three modes:

- `enforce`: reject pods that violate the profile.
- `audit`: record violations in the audit log.
- `warn`: return a warning to the client.

Labels:

```
pod-security.kubernetes.io/enforce: restricted
pod-security.kubernetes.io/enforce-version: v1.29
pod-security.kubernetes.io/warn: restricted
```

## Baseline highlights

- Host namespaces (`hostNetwork`, `hostPID`, `hostIPC`) are not allowed.
- Privileged containers are not allowed.
- `hostPath` volumes are limited.
- The `CAP_SYS_ADMIN` capability is not added.
- `seccompProfile` must not be `Unconfined`.
- The `procMount` must be `Default`.

## Restricted highlights

In addition to baseline:

- `allowPrivilegeEscalation` must be false.
- `runAsNonRoot` must be true.
- Capabilities must drop `ALL` (and may add only `NET_BIND_SERVICE`).
- `seccompProfile` must be `RuntimeDefault` or `Localhost`.
- `hostPorts` are not allowed.
- Volume types are limited to configMap, csi, downwardAPI, emptyDir, ephemeral,
  persistentVolumeClaim, projected, secret.

## What admission does not do

Admission checks fields at creation time. It does not stop a container that later
exploits a kernel bug, and it does not check the image contents or the runtime
behavior. Combine it with least-privilege RBAC, network policies, and image pinning.
