# Pomerium Identity-Aware Zero-Trust Proxy, PPL Policy Rules & Upstream JWT Attestation Knowledge Pack

Original Apache-2.0 engineering runbook covering Pomerium OIDC/IdP session sync, Pomerium Policy Language (PPL) authorization, and cryptographic upstream JWT verification.

## Included Skills
- `ppl-least-privilege-route-policies` - Pomerium Policy Language (PPL) Least-Privilege Route Rules
- `upstream-jwt-attestation-verification` - Cryptographic Upstream JWT Verification & Network Isolation
- `databroker-ha-and-signing-key-rotation` - HA Databroker Storage & Zero-Outage Key Rotation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f267e9463a3ab31231ffaa7022569e0c3120218ec93ed6a18e59b1c0cf396575`)
- Verified `stateRoot`: `sha256-698a8e1cce62c9fadaa125eea4b85ed1526f9d95a01cc45a475f161c9b3d2068`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pomerium-identity-aware-proxy-pack/build.mjs
node examples/pomerium-identity-aware-proxy-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
