# Pi-hole FTL DNS Engine, Gravity SQLite Lists, Unbound Recursive Upstream & HA Sync Pack

Original Apache-2.0 engineering runbook covering Pi-hole FTL v6 tuning, local Unbound recursive integration, Gravity database backup, and conditional forwarding.

## Included Skills
- `ftl-unbound-loopback-recursion` - Pi-hole FTL & Local Unbound Recursive Upstream
- `gravity-sqlite-and-teleporter-backups` - Gravity SQLite Integrity & Teleporter Backups
- `conditional-forwarding-and-loop-guards` - Conditional Forwarding & DNS Loop Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c8286d5feea8629d0fbf467c67b07e635305785b9ce371bc0f4ebec74f3ec36b`)
- Verified `stateRoot`: `sha256-0f1a6a1c5c29384cdefcf8e57fdc98eb7da8fa771d7ff6ef9d4db453d5fd0d55`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pihole-ftl-gravity-unbound-recursive-dns-pack/build.mjs
node examples/pihole-ftl-gravity-unbound-recursive-dns-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
