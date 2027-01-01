# MIT Kerberos (krb5) KDC Primary/Replica HA, kpropd Incremental Sync, AES-256 & Keytabs Pack

Original Apache-2.0 engineering runbook covering MIT krb5 KDC incremental kpropd replication, weak-enctype removal, automated keytab rotation, and clock-skew hygiene.

## Included Skills
- `aes256-enctypes-and-kdc-hardening` - Modern AES-256 Enctypes & Pre-Authentication Enforcement
- `kpropd-incremental-replica-ha` - Incremental iprop (kpropd) Primary-to-Replica Sync
- `zero-downtime-keytab-rotation-and-backups` - Zero-Downtime Keytab Rotation & Master Key Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: cb7b8271cab1d58104361cd4d36061a53f3dd806d7309bac8596c5ba921397e2`)
- Verified `stateRoot`: `sha256-a64ccd99eebbfad996765e089bc1a705d7296c0e37dfc01964bc8df547d87b5e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kerberos-mit-krb5-kdc-ha-keytab-rotation-pack/build.mjs
node examples/kerberos-mit-krb5-kdc-ha-keytab-rotation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
