# Railway Private Networking, Zero-Downtime Healthchecks & Volume Backups Knowledge Pack

Original Apache-2.0 engineering runbook covering Railway `.railway.internal` IPv6 private mesh, zero-downtime healthcheck cutovers, ephemeral vs persistent volume backups, and config-as-code.

## Included Skills
- `private-networking-and-ipv6-binding` - Railway .railway.internal IPv6 Private Mesh & Egress Savings
- `healthchecks-and-config-as-code` - railway.toml Config-as-Code, Healthcheck Cutovers & Graceful SIGTERM
- `volumes-and-migration-predeploy` - Pre-Deploy Migrations, Persistent Volume Limits & Off-Site Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ac2716e5e74d5a806dc4b19b9d0282dddf5c703899ad1a0b9a896dd695f11c41`)
- Verified `stateRoot`: `sha256-b0dd75aff3a6dda384800d2f7ae725c4356ecbb0b1f5fe2ba0d95b47d935e3ed`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/railway-nixpacks-private-networking-pack/build.mjs
node examples/railway-nixpacks-private-networking-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
