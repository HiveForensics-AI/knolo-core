---
name: openssh-proxyjump-and-no-agent-forwarding
description: Prevent lateral SSH key hijacking on jump hosts by replacing ForwardAgent with ProxyJump (-J) and requiring FIDO2 sk-ed25519 keys.
---
# Bastion ProxyJump & FIDO2 Hardware Keys

## Lateral-Movement Defense
- Always use `ProxyJump bastion.internal` (`ssh -J`) instead of `ForwardAgent yes`; `ProxyJump` tunnels end-to-end encrypted SSH from your laptop without exposing your SSH agent socket to root on the jump host.
- Require hardware-backed resident FIDO2 keys (`ssh-keygen -t ed25519-sk -O verify-required`) for production admins so private keys cannot be exfiltrated from laptops.
- Configure `ControlMaster auto` + `ControlPersist 5m` only on trusted workstations with `0700` socket directories.
