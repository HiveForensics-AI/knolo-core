---
name: master-pki-and-gpg-pillar-encryption
description: Prevent unauthorized minion enrollment and protect Pillar secrets at rest in SaltStack.
---
# Minion PKI Verification & GPG-Encrypted Pillars

## Operational Guidance
- Keep auto_accept: False on Salt Masters, verify minion fingerprints out-of-band via salt-key -f, and encrypt sensitive Pillar values with the SaltStack GPG renderer.
- Restrict file_roots and pillar_roots per environment (base/staging/prod) and enable pillar_safe_render_error to prevent secret leaks in tracebacks.
