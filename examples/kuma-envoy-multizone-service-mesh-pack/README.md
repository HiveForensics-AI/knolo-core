# CNCF Kuma Multi-Zone Service Mesh, MeshTrafficPermission Zero-Trust & ZoneIngress Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering Kuma Global/Zone control-plane sync, MeshTrafficPermission mTLS enforcement, MeshTimeout/MeshRetry policies, and ZoneEgress.

## Included Skills
- `global-zone-control-plane-architecture` - Kuma Global/Zone Control-Plane Resilience & KDS Security
- `zero-trust-meshtrafficpermission-and-mtls` - mTLS CA Integration & Explicit MeshTrafficPermission Rules
- `meshtimeout-meshretry-and-circuit-breakers` - Standardized MeshTimeout, MeshRetry & Circuit-Breaker Policies

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 854c0adac7774fd6f9796e62129492969d771bf23383c865f32bf5671e99e188`)
- Verified `stateRoot`: `sha256-813139cbe6af1ec2f2429a946277369303fc608a281fc819370a3f77260a13bd`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kuma-envoy-multizone-service-mesh-pack/build.mjs
node examples/kuma-envoy-multizone-service-mesh-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
