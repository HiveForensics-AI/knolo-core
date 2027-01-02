# HSM PKCS#11 Sessions, Envelope Key Wrapping & Rotation Ceremonies Knowledge Pack

Cryptographic operations runbooks for PKCS#11 HSM session pooling, envelope DEK/KEK wrapping, and zero-downtime key rotation.

## Included Skills
- `hsm-pkcs11-session-pooling-and-recovery` - PKCS#11 Session Pooling, Fork Safety & CKR Recovery
- `hsm-envelope-wrapping-and-non-extractable-keks` - Non-Extractable KEKs, AEAD Envelope Encryption & Nonce Discipline
- `hsm-key-ceremony-and-zero-downtime-rotation` - M-of-N Key Ceremonies, Dual-Version Rotation & Audit Trails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 89993ebc3c637d83aee4936aabfe7309b2535cf3720e4fff7eb5497d40c447dc`)
- Verified `stateRoot`: `sha256-70bade5b8090ed9e5f14a8b6a8fb8566de9945bfcbdc1dfd2de8eba7befed043`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/hsm-pkcs11-kms-envelope-pack/build.mjs
node examples/hsm-pkcs11-kms-envelope-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
