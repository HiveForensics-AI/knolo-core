---
name: ami-ari-loopback-and-least-privilege
description: Prevent Asterisk Manager (AMI) and REST Interface (ARI) takeover.
---
# AMI/ARI Loopback Binding & Scoped Permissions

## Operational Guidance
- Bind manager.conf (AMI) and http.conf (ARI) to 127.0.0.1 with TLS enabled when accessed remotely, granting only the exact read/write event classes each integration needs.
- Never run Asterisk as root; run under a dedicated asterisk user with CAP_NET_BIND_SERVICE/CAP_SYS_NICE as required.
