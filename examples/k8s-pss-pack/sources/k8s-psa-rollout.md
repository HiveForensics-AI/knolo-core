# Pod Security Admissions: rollout and exceptions

This note is an original summary of how teams adopt PSA without breaking workloads.

## Rollout order

1. Label namespaces with `warn` and `audit` at the target profile.
2. Collect warnings and audit records for a week.
3. Fix workloads, starting with the ones that are violated most.
4. Flip `enforce` on non-production first.
5. Keep an explicit version label so a cluster upgrade does not silently change the
   policy.

## Exceptions

Some system workloads genuinely need privileges: CNI plugins, storage drivers,
metrics agents. Isolate them:

- Put them in dedicated namespaces with `privileged` enforced, not in the default
  namespace.
- Use a separate service account with narrow RBAC.
- Document why each exception exists and review it.

A common anti-pattern is setting `enforce: privileged` on `default` or on all
namespaces to "fix" warnings.

## Interaction with other controls

- **RBAC**: PSS does not stop a user from creating a pod in a namespace they can write to; if every namespace is privileged, PSS is meaningless.
- **Admission webhooks**: PSS is one controller; policy engines (OPA/Kyverno) can add image provenance and registry checks.
- **NetworkPolicy**: default-deny egress and ingress for workload namespaces.
- **Image pinning**: digest, not tag; signature verification where available.
- **Runtime security**: seccomp and AppArmor/SELinux are enforced at runtime, not only declared.

## Verifying a namespace

```bash
kubectl get ns demo -o jsonpath='{.metadata.labels}'
kubectl auth can-i create pods --namespace demo
kubectl apply --dry-run=server -f pod.yaml -n demo
```

The dry-run is the practical check: it runs the actual admission chain.
