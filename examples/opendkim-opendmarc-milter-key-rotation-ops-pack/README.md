# OpenDKIM & OpenDMARC Milter Pipelines, Multi-Domain KeyTable, Rotation & RUA Reports Pack

Original Apache-2.0 engineering runbook covering OpenDKIM KeyTable/SigningTable multi-domain signing, zero-downtime selector rotation, and OpenDMARC verification.

## Included Skills
- `multi-domain-keytable-and-rotation` - Multi-Domain KeyTable & Zero-Downtime Selector Rotation
- `opendmarc-verification-and-arc-awareness` - OpenDMARC Policy Enforcement & Alignment Reporting
- `unix-socket-chroot-and-key-testing` - Postfix Chroot Socket Permissions & opendkim-testkey

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 76578cc0999ce32ccaab5ba2d62a51d7f4518a99330873899e0012fc6b49afb5`)
- Verified `stateRoot`: `sha256-0d362e38f6eb179f977d1ac820fc58e3059dc3bb7673cf3f2974f9f47a23a757`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/opendkim-opendmarc-milter-key-rotation-ops-pack/build.mjs
node examples/opendkim-opendmarc-milter-key-rotation-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
