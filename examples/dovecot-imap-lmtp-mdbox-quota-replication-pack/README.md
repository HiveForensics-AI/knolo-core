# Dovecot IMAP/LMTP Mail Store, mdbox Storage, Quota Enforcement & dsync Replication Pack

Original Apache-2.0 engineering runbook covering Dovecot LMTP delivery, mdbox/Maildir layout, Sieve/Pigeonhole filtering, passdb/userdb pooling, and doveadm maintenance.

## Included Skills
- `lmtp-sieve-and-mdbox-storage-tuning` - LMTP Delivery, Pigeonhole Sieve & mdbox Layout
- `imap-tls-sasl-and-quota-enforcement` - IMAPS TLS Hardening, Auth Socket & Quota Enforcement
- `doveadm-backup-and-dsync-replication` - doveadm Index Recovery & dsync Replication

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 335499ad1f5a295d0cc231d25f33b25d79ef1d3aa18dda0a13012e1470d2d631`)
- Verified `stateRoot`: `sha256-82f54e1d021a0efe83e06bc978201bda317aaed54975a7ea19042998b8ec029d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dovecot-imap-lmtp-mdbox-quota-replication-pack/build.mjs
node examples/dovecot-imap-lmtp-mdbox-quota-replication-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
