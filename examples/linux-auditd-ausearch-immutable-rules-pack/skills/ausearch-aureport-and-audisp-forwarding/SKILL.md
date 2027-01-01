---
name: ausearch-aureport-and-audisp-forwarding
description: Correlate multi-record syscall events by key and forward audit streams off-host.
---
# ausearch/aureport Triage & Remote Log Forwarding

## Operational Guidance
- Use ausearch -k priv_esc -ts recent --interpret to resolve UIDs, syscalls, and hex-encoded proctitle strings during incident triage.
- Forward audit logs via audisp-remote or rsyslog/Vector to an append-only SIEM so local root compromise cannot erase historical trails.
