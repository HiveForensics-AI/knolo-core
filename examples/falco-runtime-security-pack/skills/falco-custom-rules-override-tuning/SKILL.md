# Falco Custom Rules, Exceptions & False-Positive Governance

## Operational Rules
- Never edit upstream `falco_rules.yaml` directly; place organization-specific suppressions and detections in version-controlled `falco_rules.local.yaml` using `append: true` or typed `exceptions` blocks so upstream rule upgrades merge cleanly.
- Scope every exception tightly by container image digest, namespace, binary path, and parent process rather than disabling an entire detection rule cluster-wide.
- Validate every rule change in CI with `falco --validate /etc/falco/falco_rules.local.yaml` and replay synthetic syscall tests (such as `event-generator`) to verify alert firing.
- Prioritize high-signal rules (container shell spawn, unexpected outbound socket from DB pod, reading `/etc/shadow` or service account tokens, kernel module load) as `CRITICAL`/`ERROR` pages.

## Verification Checklist
- Run `falco --validate` in CI with zero schema or macro resolution errors.
- Confirm synthetic `Terminal shell in container` test events trigger expected alerts end to end.\n