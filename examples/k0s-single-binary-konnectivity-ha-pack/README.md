# k0s Single-Binary Kubernetes Control Plane, Konnectivity Tunnels & Autopilot Upgrades Knowledge Pack

Original Apache-2.0 engineering runbook covering k0s isolated control-plane HA, Konnectivity worker egress tunnels, k0sctl declarative lifecycle, and Autopilot upgrades.

## Included Skills
- `control-plane-isolation-and-konnectivity` - Dedicated k0s Controllers & Konnectivity Egress Tunnels
- `k0sctl-declarative-provisioning-and-backups` - Declarative k0sctl Lifecycle & Automated Control-Plane Backups
- `autopilot-upgrades-and-worker-profiles` - Autopilot Rolling Upgrades & Typed WorkerProfiles

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 47f19f4d68b346de34903d9f8f69ede5e3ea0514d527eee9955a20637292c0d1`)
- Verified `stateRoot`: `sha256-aae3311e4ed8d452fcbe1a0c1adfa6a4798645f41d017efe54f8604e3881693f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/k0s-single-binary-konnectivity-ha-pack/build.mjs
node examples/k0s-single-binary-konnectivity-ha-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
