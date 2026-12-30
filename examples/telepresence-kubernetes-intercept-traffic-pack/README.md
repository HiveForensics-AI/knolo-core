# Ambassador Telepresence Kubernetes Traffic Manager, Personal Intercepts & DNS Split-Routing Knowledge Pack

Original Apache-2.0 engineering runbook covering Telepresence Traffic Manager namespace scoping, header-filtered personal intercepts, and clean VPN/DNS teardown.

## Included Skills
- `header-filtered-personal-intercepts` - Header-Filtered Personal Intercepts & Shared-Cluster Safety
- `env-and-volume-mount-isolation` - Scoped Remote Env Exports & Read-Only Volume Mounts
- `clean-quit-and-dns-recovery` - Clean Daemon Teardown & Split-DNS Conflict Prevention

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 05eb350fd5d6ac444c678c1ef2523bec9d92e61f40dbcf1da772323f96d10b13`)
- Verified `stateRoot`: `sha256-5291d80c7cb06433356d3c2219e437123051b535f975dc71993be84c26dd4e72`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/telepresence-kubernetes-intercept-traffic-pack/build.mjs
node examples/telepresence-kubernetes-intercept-traffic-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
