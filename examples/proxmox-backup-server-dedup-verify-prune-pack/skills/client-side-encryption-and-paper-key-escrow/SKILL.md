---
name: client-side-encryption-and-paper-key-escrow
description: Enable client-side AES-256-GCM encryption on Proxmox VE clients and escrow recovery paper keys offline.
---
# Client-Side PBS Encryption & Offline Recovery Key Escrow

## Operational Guidance
- Generate per-cluster client encryption keys on Proxmox VE hosts and export an ASCII paper key (proxmox-backup-client key paperkey) stored in an offline password vault/safe, because PBS cannot decrypt snapshots without the key.
- Keep separate API tokens with DatastoreBackup (append-only, no DatastoreModify/Prune) for backup clients so a compromised hypervisor cannot delete historical snapshots.
