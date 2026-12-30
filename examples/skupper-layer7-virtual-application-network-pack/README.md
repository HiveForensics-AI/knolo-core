# CNCF Skupper Layer-7 Virtual Application Network, Namespace-Scoped Links & Zero-VPN mTLS Knowledge Pack

Original Apache-2.0 engineering runbook covering Skupper router mesh linking across clouds/on-prem without cluster-admin VPNs, mTLS token expiry, and L7 cost-aware routing.

## Included Skills
- `namespace-scoped-van-and-zero-vpn` - Namespace-Scoped Virtual Application Networks & Least-Privilege Links
- `short-lived-link-tokens-and-rotation` - Single-Use Link Token Hygiene & Link Cost Routing
- `router-scaling-and-flow-observability` - Router Capacity Sizing & L7 Flow Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 19c019598af7f8d1b0dc6944129a567db7c2e1ce325f43f3e666e513054cd4aa`)
- Verified `stateRoot`: `sha256-94d7e1d8627320d63f8897c95e7e0a6cba49cc9ef666fdcda9cd03d3afec023b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/skupper-layer7-virtual-application-network-pack/build.mjs
node examples/skupper-layer7-virtual-application-network-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
