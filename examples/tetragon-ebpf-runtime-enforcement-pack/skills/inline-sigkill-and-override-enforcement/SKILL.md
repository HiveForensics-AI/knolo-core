---
name: inline-sigkill-and-override-enforcement
description: Use Tetragon inline Sigkill and LSM override actions to block container escapes and credential reads synchronously.
---
# Synchronous Inline Enforcement & Credential Guardrails

## Operational Guidance
- Block unauthorized reads of `/var/run/secrets/kubernetes.io/serviceaccount/token` or `/etc/shadow` using `security_file_open` with `matchArgs` prefix selectors and `Override` (`-1` EPERM) or `Sigkill` so the process terminates before exfiltration completes.
- Keep break-glass namespace exemptions (`kube-system`, observability DaemonSets) explicit in `matchNamespaces` and validate every policy change against a staging cluster before deploying enforcement rules to production nodes.
