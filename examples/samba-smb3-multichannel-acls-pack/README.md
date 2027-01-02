# Samba SMB3 Encryption, Multichannel Throughput & POSIX/Windows ACL Mapping Knowledge Pack

Enterprise file-server operations for Samba SMB3 signing/encryption, vfs_acl_xattr Windows ACL fidelity, SMB3 Multichannel NICs, and shadow-copy snapshots.

## Included Skills
- `samba-smb3-min-protocol-and-encryption` - Enforcing SMB3_11 Minimum Protocol, Signing/Encryption & Disabling SMB1/NTLMv1
- `samba-windows-acls-and-vfs-modules` - vfs_acl_xattr Windows ACL Mapping, fruit Mac Interop & Shadow Copy Integration
- `samba-multichannel-and-idmap-consistency` - SMB3 Multichannel RSS NICs, Consistent AD idmap Backends & Backup of TDBs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6595b368858c0794d9f670ffdd653ba6ed0c08de13ea771c6370a7ea2f8da5ee`)
- Verified `stateRoot`: `sha256-1f23bead7829d972a795514b3b14df07c970baba047d7aa9736a41bdc9e95ee2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/samba-smb3-multichannel-acls-pack/build.mjs
node examples/samba-smb3-multichannel-acls-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
