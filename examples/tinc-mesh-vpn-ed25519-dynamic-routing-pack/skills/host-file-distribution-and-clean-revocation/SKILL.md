---
name: host-file-distribution-and-clean-revocation
description: Distribute tinc hosts/ public keys via Ansible/Git and automate clean key revocation across all hubs.
---
# Automated Host-Key Distribution & Immediate Revocation

## Operational Guidance
- Manage /etc/tinc/<net>/hosts/* public key files declaratively in Git/Ansible (never committing ed25519_key.priv or rsa_key.priv) so adding or revoking a node propagates uniformly across all routers.
- Trigger tinc reload after removing a revoked host file and verify active sessions drop via tinc dump connections.
