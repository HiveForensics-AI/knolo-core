---
name: offline-attenuation-and-datalog-blocks
description: Attenuate Biscuit tokens offline with restrictive Datalog checks before delegating credentials to sub-agents.
---
# Offline Capability Attenuation & Safe Datalog Block Design

## Operational Guidance
- Issue broad service-scoped Biscuit tokens from an Ed25519 root key and attenuate them offline by appending Datalog check blocks (restricting exact resource ID, read-only operation, and short expiry) before passing credentials to workers or sub-agents.
- Remember that appended Biscuit blocks can only restrict authority (never widen it) and always inspect third-party block public keys explicitly before trusting facts emitted outside the authority block.
