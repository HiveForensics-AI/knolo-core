---
name: repokey-encryption-and-key-escrow
description: Initialize Borg repos with repokey-blake2/authenticated encryption and escrow exported paper/offline keys.
---
# Authenticated Encryption & Offline Key Escrow Verification

## Operational Guidance
- Initialize repositories with repokey-blake2 (or AES-OCB/ChaCha20 in Borg 2) and immediately run borg key export --paper / --qr-html into offline password-manager escrow, because losing both passphrase and key makes backups unrecoverable.
- Use --compression auto,zstd,6 to skip incompressible media while achieving high throughput and deduplication ratios on database dumps and application files.
