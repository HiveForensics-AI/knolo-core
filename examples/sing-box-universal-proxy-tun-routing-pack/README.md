# sing-box Universal Proxy Platform, TUN Interface, Rule-Sets & DNS Hijack Routing Pack

Original Apache-2.0 engineering runbook covering sing-box TUN auto-route isolation, compiled SRS rule-sets, fakeip/DoH split DNS, and outbound clash-mode failover.

## Included Skills
- `tun-auto-route-and-loop-prevention` - TUN Interface, Auto-Route & Routing Loop Prevention
- `compiled-srs-rule-sets-and-split-dns` - Compiled SRS Rule-Sets & Split DNS Resolution
- `urltest-failover-and-clash-api-hardening` - URLTest Outbound Failover & Clash API Hardening

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 786079449b0e04f3847fade3b2020695489e75a9c05088cf8d232ea74f5f2a75`)
- Verified `stateRoot`: `sha256-2fbf61c17f28b119fbeb133581ce6c6ad27c5e3d1210866f5af8e0b1444d7fc3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sing-box-universal-proxy-tun-routing-pack/build.mjs
node examples/sing-box-universal-proxy-tun-routing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
