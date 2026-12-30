# age Modern X25519/ChaCha20 File Encryption, Hardware YubiKey Plugins & Key Escrow Knowledge Pack

Original Apache-2.0 engineering runbook covering age/rage non-interactive key management, multi-recipient backup encryption, age-plugin-yubikey hardware keys, and CI pipelines.

## Included Skills
- `multi-recipient-files-and-backup-streaming` - Streaming Backup Encryption & Versioned Recipient Files
- `hardware-yubikey-and-ssh-key-interoperability` - Hardware-Backed age Identities & Clean Key Separation
- `key-permissions-and-recovery-drills` - Strict Identity Permissions & Automated Decrypt Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 517a94209639d872513b8b69ca69b7a489d0ae9d22678e29e6353621cfc1fb40`)
- Verified `stateRoot`: `sha256-0711ec265dced46b614a911ce2e6a0f2810bf2f641851877bf322397fad07dd8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/age-modern-x25519-file-encryption-pack/build.mjs
node examples/age-modern-x25519-file-encryption-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
