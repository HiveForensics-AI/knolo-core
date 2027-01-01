---
name: sshd-config-dropins-and-fido2-keys
description: Enforce hardware-backed keys and disable password and root login cleanly.
---
# sshd_config.d Drop-In Hardening & FIDO2 sk-ed25519

## Operational Guidance
- Place overrides in /etc/ssh/sshd_config.d/99-hardening.conf with PasswordAuthentication no, KbdInteractiveAuthentication no, PermitRootLogin no, and PubkeyAcceptedAlgorithms restricting to ed25519/sk-ed25519.
- Always test with sshd -t and verify a second live SSH session succeeds before closing your active maintenance terminal.
