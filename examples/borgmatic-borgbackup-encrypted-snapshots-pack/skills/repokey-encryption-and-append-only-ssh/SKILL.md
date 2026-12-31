---
name: repokey-encryption-and-append-only-ssh
description: Use repokey-blake2 encryption with offline key export and restrict SSH authorized_keys to borg serve --append-only.
---
# repokey-blake2 Escrow & Append-Only Ransomware Isolation

## Operational Guidance
- Initialize Borg repositories with --encryption=repokey-blake2 and export the repository key offline (borg key export --paper) alongside the passphrase, storing credentials in chmod 0600 files referenced via borgmatic credential hooks.
- Lock backup client SSH keys on the remote storage server to command='borg serve --restrict-to-repository /backups/host --append-only' so a compromised production server cannot delete historical archives.
