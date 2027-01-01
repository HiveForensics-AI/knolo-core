# ProFTPD Hardened SFTP/FTPS Server, mod_sftp, mod_ban Brute-Force & Chroot Quotas Pack

Original Apache-2.0 engineering runbook covering ProFTPD mod_sftp/mod_tls isolation, DefaultRoot chroot jails, mod_ban rate protection, and SQL/AuthUserFile accounts.

## Included Skills
- `mod-sftp-and-tls-required-lockdown` - mod_sftp Dedicated VirtualHost & Mandatory TLS
- `defaultroot-chroot-and-virtual-authfiles` - DefaultRoot Chroot Jails & Isolated AuthUserFile
- `mod-ban-and-extended-xferlog-auditing` - mod_ban Brute-Force Mitigation & ExtendedLog Auditing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: eb7c5cfe59f161892f78774b3a240f36fec6252650b7867051c6000f3baeeeea`)
- Verified `stateRoot`: `sha256-0986c3a7c4e0d19cafbcb1bf9b358fb82da879bbb658fad843e901d33c219b75`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/proftpd-mod-sftp-tls-sql-quota-hardening-pack/build.mjs
node examples/proftpd-mod-sftp-tls-sql-quota-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
