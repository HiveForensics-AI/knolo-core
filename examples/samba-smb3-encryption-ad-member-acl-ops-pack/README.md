# Samba 4 SMB3 Encryption, Active Directory Domain Member, VFS Recycle & ACL Hardening Pack

Original Apache-2.0 engineering runbook covering Samba SMB3 mandatory signing/encryption, Winbind IDMAP consistency, ZFS/XFS ACLs, and testparm validation.

## Included Skills
- `smb3-mandatory-encryption-and-protocol-floor` - SMB3 Protocol Floor, Signing & Transport Encryption
- `winbind-idmap-and-windows-acls` - Deterministic Winbind IDMAP & vfs_acl_xattr
- `vfs-shadow-copy2-and-audit-logging` - Shadow Copy Snapshots & Full-Audit Logging

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 80a88cfea9b4ac1033c9f8f7dea24b2219fd2fa72fbf9649266bbda470c909b0`)
- Verified `stateRoot`: `sha256-74d559b486a7761ed5d9a609949dfb6e924191eefc71a107e048bdda467ca17e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/samba-smb3-encryption-ad-member-acl-ops-pack/build.mjs
node examples/samba-smb3-encryption-ad-member-acl-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
