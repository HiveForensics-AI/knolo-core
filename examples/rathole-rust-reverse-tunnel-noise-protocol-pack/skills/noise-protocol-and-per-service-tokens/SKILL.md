---
name: noise-protocol-and-per-service-tokens
description: Secure rathole control and data channels with Noise_NK/XX encryption and distinct per-service tokens.
---
# Noise Protocol Transport Encryption & Per-Service Tokens

## Operational Guidance
- Configure [server.transport] / [client.transport] with type = 'noise' (Noise_NK_25519_ChaChaPoly_BLAKE2s using rathole --genkey keypairs) or TLS with verified CA certificates rather than plaintext TCP.
- Assign unique high-entropy tokens per [server.services.<name>] block instead of sharing one default_token across multiple clients or environments.
