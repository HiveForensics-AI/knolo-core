# Fedora CoreOS Ignition & Butane Declarative Immutable Host Provisioning, LUKS & Zincati Upgrades Knowledge Pack

Original Apache-2.0 engineering runbook covering Butane-to-Ignition YAML compilation, first-boot disk/LUKS partitioning, systemd unit hardening, and Zincati upgrade windows.

## Included Skills
- `butane-strict-compilation-and-version-pinning` - Strict Butane Compilation & Immutable First-Boot Provisioning
- `disk-luks-encryption-and-systemd-units` - TPM2/Tang LUKS Disk Encryption & Declarative Systemd Units
- `zincati-fleet-lock-upgrade-windows` - Zincati Maintenance Windows & FleetLock Coordinated Reboots

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 385f371e98ee37f8b4e55906bc2141c59c82fd091b6911ddf7ec9c8c64060df4`)
- Verified `stateRoot`: `sha256-00c8c41c1b107eef89d5555bc0ebc8d56efc7fe20bf934eedd31921c13b00ff1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ignition-butane-immutable-linux-provisioning-pack/build.mjs
node examples/ignition-butane-immutable-linux-provisioning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
