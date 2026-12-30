---
name: hardware-yubikey-and-ssh-key-interoperability
description: Protect break-glass age identities on hardware YubiKeys via age-plugin-yubikey and audit SSH key reuse carefully.
---
# Hardware-Backed age Identities & Clean Key Separation

## Operational Guidance
- Store production break-glass age identities on hardware PIV tokens via age-plugin-yubikey (requiring physical touch + PIN) rather than leaving raw AGE-SECRET-KEY-1... plaintext files on laptops.
- Generate dedicated X25519 age keys (age-keygen) for production automation instead of reusing personal SSH Ed25519 keys, keeping secret decryption lifecycles decoupled from SSH host access.
