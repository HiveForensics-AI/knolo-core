---
name: state-encryption-and-blast-radius-splitting
description: Prevent state corruption, credential leaks, and risky monolithic applies.
---
# State Encryption, Locking & Layered State Isolation

## Operational Guidance
- Split infrastructure into independent state roots by lifecycle and blast radius (network/IAM vs database vs app tier) and enable OpenTofu native state encryption (KMS/PBKDF2) on remote backends.
- Require remote state locking and block direct developer laptop applies via IAM role separation.
