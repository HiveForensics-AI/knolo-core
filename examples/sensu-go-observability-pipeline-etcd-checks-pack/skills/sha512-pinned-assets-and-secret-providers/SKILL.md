---
name: sha512-pinned-assets-and-secret-providers
description: Pin Sensu dynamic runtime assets by immutable SHA-512 digest and resolve credentials via Vault/Env secrets.
---
# SHA-512 Pinned Runtime Assets & External Secret Providers

## Operational Guidance
- Verify and pin every Sensu Asset build URL with its exact sha512 checksum (mirroring critical plugin tarballs internally) so upstream asset changes cannot silently alter check execution.
- Inject handler webhook tokens and database check passwords via Sensu Secrets (VaultProvider or Env) instead of plaintext check command strings.
