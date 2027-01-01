# vsftpd Hardened Explicit FTPS (TLS), Chroot Jails, Passive Port Ranges & Virtual Users Pack

Original Apache-2.0 engineering runbook covering vsftpd mandatory TLS 1.2+/1.3, chroot writeable-root safety, passive firewall ranges, and PAM virtual user isolation.

## Included Skills
- `mandatory-ftps-tls-and-session-reuse` - Mandatory Explicit FTPS & TLS Data Channel Security
- `chroot-jail-and-virtual-user-isolation` - Chroot Local Users & Non-Shell Virtual Account Isolation
- `passive-port-range-and-xferlog-auditing` - Bounded Passive Port Ranges & Dual Transfer Logging

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 07b46861bddfed2b0f9093eef0727c35e7b2248ba7c4bbecf52464ea16930416`)
- Verified `stateRoot`: `sha256-b7e57d5fe62887e09b11d0b6d7bb494037ad7fc17980fe3d2631f169036955a3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vsftpd-ftps-tls-chroot-passive-ports-pack/build.mjs
node examples/vsftpd-ftps-tls-chroot-passive-ports-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
