---
name: openssh-sshd-config-hardening-and-audit
description: Harden sshd safely without locking out administrators using PasswordAuthentication no, modern KEX/MAC suites, and sshd -t validation.
---
# sshd Hardening & Safe Rollout

## Daemon Security
- Enforce `PermitRootLogin no`, `PasswordAuthentication no`, `KbdInteractiveAuthentication no`, `AllowAgentForwarding no`, `X11Forwarding no`, and `MaxAuthTries 3` in `/etc/ssh/sshd_config.d/99-hardening.conf`.
- Restrict algorithms to modern AEAD/curve suites (`curve25519-sha256`, `chacha20-poly1305@openssh.com`, `aes256-gcm@openssh.com`, `ssh-ed25519`).
- Always validate `sshd -t` and test a second live SSH session before closing your current admin terminal after reloading `sshd`.
