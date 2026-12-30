# Stalwart Mail Server Rust JMAP/IMAP/SMTP, DKIM/DMARC/MTA-STS & S3 Blob Storage Knowledge Pack

Original Apache-2.0 engineering runbook covering Stalwart Mail automated Ed25519/RSA DKIM signing, MTA-STS/DANE delivery hardening, PostgreSQL+S3 HA, and Sieve filtering.

## Included Skills
- `dkim-dmarc-mta-sts-deliverability` - Dual DKIM Signing, DMARC Alignment & MTA-STS Hardening
- `jmap-imap-and-blob-storage-separation` - Metadata/Blob Separation & S3 Storage Scaling
- `acme-tls-and-oauth-admin-lockdown` - Automated ACME TLS & Admin Interface Lockdown

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bc2fd4e94de772c33b487afcf9c12215ff092150aa04324dcfd4f5a66face68d`)
- Verified `stateRoot`: `sha256-f4e9b53f36c67cfb78fe2597ec6da9c4c22698e551d913c7e4e162605ef9d551`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/stalwart-mail-jmap-dkim-dmarc-pack/build.mjs
node examples/stalwart-mail-jmap-dkim-dmarc-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
