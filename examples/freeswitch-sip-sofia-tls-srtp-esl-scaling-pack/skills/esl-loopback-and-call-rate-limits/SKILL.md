---
name: esl-loopback-and-call-rate-limits
description: Protect mod_event_socket from remote command execution and cap call-per-second bursts.
---
# Event Socket Layer (ESL) Lockdown & CPS Guardrails

## Operational Guidance
- Bind event_socket.conf.xml strictly to 127.0.0.1 (or private VPN IP) with a high-entropy password and apply-inbound-acl, since ESL grants full switch control.
- Set max-sessions, sessions-per-second, and mod_limit per-tenant concurrent channel caps to stop runaway dialers or SIP floods.
