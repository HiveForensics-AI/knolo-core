---
name: lmtp-sieve-and-mdbox-storage-tuning
description: Deliver mail from Postfix via LMTP with server-side Sieve rules and compact mdbox storage.
---
# LMTP Delivery, Pigeonhole Sieve & mdbox Layout

## Operational Guidance
- Use Dovecot LMTP over a restricted Unix socket inside Postfix chroot rather than spawning per-message dovecot-lda processes.
- Pair mdbox with scheduled doveadm purge and doveadm fts optimize jobs so expunged messages actually reclaim filesystem blocks.
