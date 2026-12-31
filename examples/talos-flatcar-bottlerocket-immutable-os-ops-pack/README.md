# Bottlerocket & Flatcar Immutable Container Linux, A/B Atomic Updates, SELinux/Ignition & Node Recovery Pack

Original Apache-2.0 engineering runbook covering Bottlerocket TOML API settings, Flatcar Butane/Ignition + Nebraska updates, A/B rootfs rollback, and SSH-less node debugging.

## Included Skills
- `immutable-rootfs-and-ab-atomic-upgrades` - A/B Atomic OS Upgrades & Coordinated Node Draining
- `sshless-admin-containers-and-selinux-enforcing` - SSH-Less Host Operations & SELinux Enforcing Posture
- `declarative-userdata-and-cattle-node-replacement` - Declarative Node Provisioning & Ephemeral Replacement

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f7730373b8252e50ca4b33a3cd52b6f78717f9814e8e88b278a8bd4738d44f08`)
- Verified `stateRoot`: `sha256-0a876b48819ba7c7f0afe8938e8e44a3352fe1a47bc6a816b83270732278e4a2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/talos-flatcar-bottlerocket-immutable-os-ops-pack/build.mjs
node examples/talos-flatcar-bottlerocket-immutable-os-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
