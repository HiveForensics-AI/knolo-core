# Tailscale & Headscale Mesh VPN ACL Policy, Subnet Routers & DERP Relay Pack

Original Apache-2.0 engineering runbook covering Tailscale/Headscale tag-based ACLs, HA subnet routers, SSH session recording, and self-hosted DERP relays.

## Included Skills
- `tag-based-acls-and-key-expiry` - Tag-Based Workload ACLs & OAuth Ephemeral Auth Keys
- `ha-subnet-routers-and-derp-visibility` - High-Availability Subnet Routers & Direct NAT Traversal Checks

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: cb36683a9606d4b0bcdb1624dc2cd93afe2b91157e47d8cb161a95e1e02291cf`)
- Verified `stateRoot`: `sha256-5e1a13faf27895712438af1dc8277ad5e278dd7efb16fcee0c5a9b335065f51e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/tailscale-headscale-acl-subnet-router-ops-pack/build.mjs
node examples/tailscale-headscale-acl-subnet-router-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
