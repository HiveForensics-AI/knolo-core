---
name: key-permissions-and-recovery-drills
description: Enforce 0600 file permissions, authenticated ChaCha20-Poly1305 verification, and automated decrypt drills.
---
# Strict Identity Permissions & Automated Decrypt Verification

## Operational Guidance
- Mount age identity files strictly as 0400/0600 tmpfs secrets in containers and strip them from shell history and container layers completely.
- Test end-to-end age -d decryption against recent encrypted backups on a recurring schedule to verify recipient lists match active escrow identities before an incident occurs.
