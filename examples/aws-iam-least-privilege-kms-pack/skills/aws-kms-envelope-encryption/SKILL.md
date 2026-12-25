---
name: aws-kms-envelope-encryption
description: Using KMS GenerateDataKey envelope encryption with authenticated EncryptionContext and automatic annual key rotation.
---

# AWS KMS Envelope Encryption, Encryption Context & Key Rotation

## Cryptographic Hygiene
- Use KMS envelope encryption (`GenerateDataKey` + local AES-256-GCM) with a mandatory `EncryptionContext` (tenant_id, record_id, purpose) checked via `kms:EncryptionContext:*` policy conditions to prevent ciphertext swapping across tenants.
- Enable automatic annual KMS key rotation and split KMS key administration (`kms:PutKeyPolicy`) from cryptographic data-plane usage (`kms:Encrypt`, `kms:Decrypt`).
