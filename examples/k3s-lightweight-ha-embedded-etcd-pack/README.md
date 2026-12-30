# K3s Lightweight Kubernetes Embedded Etcd HA, Air-Gap Bundles & Traefik/Flannel Hardening Knowledge Pack

Original Apache-2.0 engineering runbook covering K3s 3-node embedded etcd quorum, S3 snapshot scheduling, air-gap tarball/registry installs, and kube-vip control-plane VIPs.

## Included Skills
- `embedded-etcd-ha-and-s3-snapshots` - K3s Embedded Etcd HA & Automated S3 Snapshot Schedules
- `component-disabling-and-registries-yaml` - Declarative Component Overrides & Air-Gapped Registry Mirrors
- `protect-kernel-defaults-and-upgrades` - Secrets Encryption, Kernel Guardrails & Rolling Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 998afd6f1b53c0cfdc7006d3d8d0915481a659d8d62fee14d9f0553e1869d3b4`)
- Verified `stateRoot`: `sha256-eed22513d9c3109e010f6bb59f9e07abfa590dec1accf22280890576e2ddf979`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/k3s-lightweight-ha-embedded-etcd-pack/build.mjs
node examples/k3s-lightweight-ha-embedded-etcd-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
