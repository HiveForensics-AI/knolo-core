---
name: hsm-envelope-wrapping-and-non-extractable-keks
description: Scale HSM throughput safely by keeping KEKs non-extractable inside hardware and encrypting payloads with per-object AEAD DEKs.
---
# Envelope Encryption with Non-Extractable HSM KEKs

## Key Hierarchy Rules
- Provision root Key Encryption Keys (KEKs) inside the HSM with `CKA_EXTRACTABLE=false` and `CKA_SENSITIVE=true` so raw key material never enters host RAM.
- Generate a fresh random 256-bit Data Encryption Key (DEK) per object or bounded batch, wrap it via `CKM_AES_KEY_WRAP_PAD` / `CKM_RSA_PKCS_OAEP`, and store `kek_version` alongside ciphertext.
- Bind record identifiers and tenant IDs into AES-GCM/XChaCha20-Poly1305 Associated Data (AAD) to prevent ciphertext swapping across records.
