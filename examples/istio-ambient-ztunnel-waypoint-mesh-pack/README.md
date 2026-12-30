# Istio Ambient Mode Sidecarless ztunnel mTLS, L7 Waypoint Proxies & AuthorizationPolicy Knowledge Pack

Original Apache-2.0 engineering runbook covering Istio Ambient ztunnel per-node L4 HBONE encryption, namespace-scoped L7 Waypoint Envoy proxies, and zero-restart onboarding.

## Included Skills
- `ztunnel-l4-hbone-zero-restart-onboarding` - Sidecarless ztunnel L4 HBONE Onboarding & Identity Hygiene
- `selective-l7-waypoint-proxies` - Selective L7 Waypoint Proxies & Latency/Cost Economy
- `ambient-policy-placement-and-upgrades` - L4 vs L7 Policy Placement & In-Place ztunnel Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6f7c6395c7f2c06c48902155fc457dff5ccc997c5ca459464da1edb1f16add89`)
- Verified `stateRoot`: `sha256-f7ced846caf496088a44c109a7ad72449b5ed29aa240e10ce97622e163238568`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/istio-ambient-ztunnel-waypoint-mesh-pack/build.mjs
node examples/istio-ambient-ztunnel-waypoint-mesh-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
