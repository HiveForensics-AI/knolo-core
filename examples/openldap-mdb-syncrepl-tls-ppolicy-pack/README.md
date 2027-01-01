# OpenLDAP 2.6 LMDB (mdb), Multi-Provider SyncRepl, StartTLS/LDAPS & ppolicy Pack

Original Apache-2.0 engineering runbook covering OpenLDAP cn=config OLC management, LMDB sizing, multi-provider SyncRepl replication, ACL hardening, and slapcat backups.

## Included Skills
- `olc-mdb-sizing-and-index-hygiene` - cn=config (OLC), LMDB maxsize & Attribute Indexing
- `syncrepl-multi-provider-and-tls-enforcement` - Multi-Provider SyncRepl & Mandatory TLS Enforcement
- `acl-least-privilege-ppolicy-and-slapcat` - ACL Least Privilege, ppolicy Overlay & slapcat Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4e7a3a2d5be1e85da8d355983e6c9a3652bfc277b1ede3ddd3cce258e8e7d2b3`)
- Verified `stateRoot`: `sha256-56df519156c43c120c8743e23bbd530d20d1c21e85e46ba01de49a4f8b73e509`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/openldap-mdb-syncrepl-tls-ppolicy-pack/build.mjs
node examples/openldap-mdb-syncrepl-tls-ppolicy-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
