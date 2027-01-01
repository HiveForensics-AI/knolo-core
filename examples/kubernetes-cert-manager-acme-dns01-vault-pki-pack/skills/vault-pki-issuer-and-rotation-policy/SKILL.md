---
name: vault-pki-issuer-and-rotation-policy
description: Automate short-lived internal mTLS certificates with forced private-key rotation.
---
# Internal Vault PKI ClusterIssuer & Private Key Rotation

## Operational Guidance
- Set privateKey.rotationPolicy: Always and short duration/renewBefore windows (e.g., 72h / 24h) on internal Vault PKI Certificate resources.
- Use trust-manager Bundle resources to distribute internal root CAs cleanly into ConfigMaps across all application namespaces.
