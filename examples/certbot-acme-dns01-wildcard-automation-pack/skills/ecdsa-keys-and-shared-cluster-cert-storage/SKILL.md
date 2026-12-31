---
name: ecdsa-keys-and-shared-cluster-cert-storage
description: Standardize on ECDSA P-256 keys and centralize ACME issuance in multi-node clusters to avoid rate limits.
---
# ECDSA Key Defaults & Centralized Multi-Node Issuance

## Operational Guidance
- Issue ECDSA (--key-type ecdsa --elliptic-curve secp256r1) certificates for faster TLS handshakes and smaller chains unless legacy clients strictly require RSA-2048.
- In multi-node web farms, never let 20 servers independently request the same certificate; centralize issuance on one coordinator or cert-manager/Vault PKI and distribute renewals atomically.
