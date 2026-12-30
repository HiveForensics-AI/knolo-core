---
name: key-rotation-and-master-key-escrow
description: Back up Sealed Secrets controller private keys offline and re-encrypt secrets cleanly via kubeseal --re-encrypt.
---
# Automated 30-Day Key Rotation & Disaster-Recovery Key Escrow

## Operational Guidance
- Back up all active and historical sealed-secrets-key* Secrets from kube-system into an encrypted external KMS/Vault store because losing the controller private key prevents decrypting existing Git-committed SealedSecrets on cluster rebuild.
- Remember that automatic 30-day key rotation only encrypts newly sealed secrets; schedule periodic kubeseal --re-encrypt sweeps when retiring compromised or aged sealing keys.
