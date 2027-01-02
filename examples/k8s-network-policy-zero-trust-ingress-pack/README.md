# Kubernetes Zero-Trust NetworkPolicy, Gateway API & Egress Isolation Knowledge Pack

Original Apache-2.0 engineering runbook covering default-deny Kubernetes NetworkPolicies, Gateway API TLS termination, DNS/egress allowlists, and metadata SSRF blocking.

## Included Skills
- `default-deny-network-policies` - Default-Deny Kubernetes NetworkPolicy & Explicit DNS Egress
- `egress-imds-ssrf-and-fqdn-controls` - Cloud IMDS Blocking, Egress Gateways & Static Allowlists
- `gateway-api-tls-and-header-sanitization` - Kubernetes Gateway API TLS Termination & Header Sanitization

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a1f0686d15fddfb953ac218b9987272b71923aadba5764ed2993c63c0672b1a4`)
- Verified `stateRoot`: `sha256-289844a88d64e41ff65acca38094155fcb65de2cbb5f90bac8fc779d06c75799`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/k8s-network-policy-zero-trust-ingress-pack/build.mjs
node examples/k8s-network-policy-zero-trust-ingress-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
