---
name: swanctl-ikev2-and-modern-aead-ciphers
description: Migrate legacy ipsec.conf to swanctl.conf enforcing IKEv2, AES-GCM/ChaCha20 AEAD, and strong DH groups.
---
# Declarative swanctl.conf & Modern IKEv2 AEAD Proposals

## Operational Guidance
- Use strongSwan modern VICI / swanctl.conf instead of deprecated starter/ipsec.conf, pinning version=2 (IKEv2 only) and explicit strict proposals (aes256gcm16-prfsha384-ecp384! or chacha20poly1305) with trailing exclamation marks to forbid weak fallback negotiation.
- Authenticate site-to-site gateways with mutual X.509 certificates signed by an internal PKI (with CRL/OCSP checks) rather than shared static PSKs whenever managing more than a handful of tunnels.
