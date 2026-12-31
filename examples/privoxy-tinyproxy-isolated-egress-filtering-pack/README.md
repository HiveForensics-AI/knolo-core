# Tinyproxy & Privoxy Lightweight Container Egress Proxies, Upstream Chaining, Filter ACLs & Memory Hygiene Pack

Original Apache-2.0 engineering runbook covering Tinyproxy/Privoxy minimal-footprint egress allowlists for CI/agent sandboxes, ConnectPort restrictions, and loopback binding.

## Included Skills
- `default-deny-filter-lists-and-connect-ports` - Default-Deny Sandbox Egress Filters & Port Restrictions
- `privoxy-actions-and-upstream-forwarding` - Privoxy Action Rules & Safe Upstream Forwarding
- `minimal-container-sandboxing-and-log-auditing` - Read-Only Sidecar Hardening & Egress Audit Telemetry

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e631e63374580457b82f9a455e70f7c546c424f40608416c42ddb5594f608192`)
- Verified `stateRoot`: `sha256-717fc5b610a6970c2f5b33cb2d0436f1e61e5d047cd1fb3750c73408ac2211a7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/privoxy-tinyproxy-isolated-egress-filtering-pack/build.mjs
node examples/privoxy-tinyproxy-isolated-egress-filtering-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
