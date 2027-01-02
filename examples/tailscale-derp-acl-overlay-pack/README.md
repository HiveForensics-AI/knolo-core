# Tailscale WireGuard Overlay ACLs, Subnet Routers, Exit Nodes & DERP Latency Knowledge Pack

Zero-trust mesh networking runbooks for Tailscale tag-based ACL policies, HA subnet routers, NAT traversal diagnostics, and key expiry hygiene.

## Included Skills
- `tailscale-tag-based-acls-and-grants` - Tag-Based Server Identity, Least-Privilege ACLs & CI Policy Tests
- `tailscale-ha-subnet-routers-and-nat` - HA Subnet Routers, NAT Traversal & DERP Relay Latency Diagnosis
- `tailscale-ephemeral-keys-and-expiry` - Ephemeral Auth Keys, OAuth Clients & Key Expiry Automation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c490400a6b688dec5e671e2dc7c24054e68caf24bedd9ab2d9a84a340980370d`)
- Verified `stateRoot`: `sha256-449d099d46e1b312a3bc179d6c3980fe6178b4fb21507d313821fb2fa1b0a717`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/tailscale-derp-acl-overlay-pack/build.mjs
node examples/tailscale-derp-acl-overlay-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
