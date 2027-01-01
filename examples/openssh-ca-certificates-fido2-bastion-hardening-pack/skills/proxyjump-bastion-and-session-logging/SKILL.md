---
name: proxyjump-bastion-and-session-logging
description: Traverse private subnets without exposing SSH agent sockets on intermediate jump hosts.
---
# Hardened ProxyJump Bastions & Zero Agent Forwarding

## Operational Guidance
- Use ProxyJump (-J bastion) instead of ForwardAgent yes so private key signing stays strictly on the local workstation/FIDO2 token.
- Disable AllowTcpForwarding/X11Forwarding on application servers where unneeded and ship sshd auth logs with certificate serial/key_id fields to SIEM.
