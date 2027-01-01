# Dockge Self-Hosted Docker Compose Manager, /opt/stacks Layout, Agent Links & Backup Pack

Original Apache-2.0 engineering runbook covering Dockge filesystem-native Compose management, reverse-proxy SSO protection, multi-host agents, and stack backup hygiene.

## Included Skills
- `filesystem-native-stacks-and-git-hygiene` - Filesystem-Native /opt/stacks Layout & Git Versioning
- `auth-reverse-proxy-and-docker-socket-risk` - Strict Reverse-Proxy Access Control & Socket Security
- `image-pinning-and-offhost-volume-backups` - Pinned Image Tags & Consistent Stack Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 11a91568b347abb87b84a3376ea46aa15d16a4ea2e55823d60c5e311b98e8764`)
- Verified `stateRoot`: `sha256-b31975b3186b36e254fa54fece0a6a100bdc39c0c3f2cc75deb01e0b1db24b48`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dockge-compose-stack-manager-git-backup-ops-pack/build.mjs
node examples/dockge-compose-stack-manager-git-backup-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
