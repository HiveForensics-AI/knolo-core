# CNCF Istio Strict mTLS, Sidecar Scope Pruning & AuthorizationPolicy Pack

Original Apache-2.0 engineering runbook covering Istio PeerAuthentication STRICT, Sidecar egress scope pruning, L7 AuthorizationPolicy deny-by-default, and canary upgrades.

## Included Skills
- `strict-mtls-and-sidecar-scope-pruning` - PeerAuthentication STRICT & Sidecar Egress Config Pruning
- `canary-revision-upgrades-and-istiod-ha` - Canary Revision Control-Plane Upgrades & istiod HA

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a2b9fb71cd9080ad05bbf3f4b44ba5fd34b38c696a7657d65f709adde730d041`)
- Verified `stateRoot`: `sha256-00eaf1ab7609ea6fce68f4f44c1ba207a05abe881734eff4e503580acb6bae8f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/istio-ambient-mesh-mtls-authorization-ops-pack/build.mjs
node examples/istio-ambient-mesh-mtls-authorization-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
