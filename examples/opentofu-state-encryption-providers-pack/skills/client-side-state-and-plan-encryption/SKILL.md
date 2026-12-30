---
name: client-side-state-and-plan-encryption
description: Enable OpenTofu native state and plan encryption with KMS-backed AES-GCM and fallback key rotation.
---
# Native OpenTofu State & Plan Encryption Key Rotation

## Operational Guidance
- Declare terraform encryption blocks with KMS key_provider, aes_gcm method, and enforced=true on both state and plan so sensitive attributes never reach remote state buckets or CI plan artifacts in plaintext.
- During key rotation, attach the previous method inside a fallback block for one tofu apply cycle to re-encrypt state cleanly before removing the deprecated key provider.
