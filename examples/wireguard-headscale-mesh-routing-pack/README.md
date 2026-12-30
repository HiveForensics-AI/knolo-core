# WireGuard & Headscale Private Mesh Routing, DERP Relays & Subnet ACLs Knowledge Pack

Original Apache-2.0 engineering runbook covering WireGuard MTU tuning, self-hosted Headscale coordination, custom DERP relays, and least-privilege subnet router ACLs.

## Included Skills
- `wireguard-mtu-keepalive-and-roaming` - WireGuard MTU Sizing & NAT Traversal Reliability
- `headscale-acl-tags-and-preauth-keys` - Headscale Tag-Based ACLs & Ephemeral Node Enrollment
- `private-derp-relays-and-key-rotation` - Private DERP Fallback & Coordinate Server High Availability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 65943f382ed11cacfda904535f520e7e6250c801ba05e0198dd01d1b2ca4fd89`)
- Verified `stateRoot`: `sha256-fffddb364191aa52b80021576f39d0aa82f925e304a5f9e2c8d0c856cc2003ed`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/wireguard-headscale-mesh-routing-pack/build.mjs
node examples/wireguard-headscale-mesh-routing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
