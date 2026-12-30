# Casdoor OIDC/SAML Identity Broker, Multi-Tenant Organizations & Token Signing Hygiene Knowledge Pack

Original Apache-2.0 engineering runbook covering Casdoor OIDC/PKCE app isolation, RSA/ECDSA certificate rotation, MFA enforcement, and PostgreSQL/Redis HA scaling.

## Included Skills
- `oidc-pkce-and-redirect-allowlists` - Casdoor OIDC PKCE Enforcement & Exact Redirect Hygiene
- `organization-isolation-and-mfa` - Multi-Tenant Organization Boundaries & Mandatory MFA
- `jwks-cert-rotation-and-ha-persistence` - Zero-Downtime JWKS Rotation & Stateless HA Persistence

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 982674adf0147ecd57b78ffaf40a637e6c02eff06192e2fb7d285cf2fc53851b`)
- Verified `stateRoot`: `sha256-da414620a59b591187d1e05440ff4b78dc4c23be999d3ac0c5df2ae18a54dbe9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/casdoor-oidc-saml-identity-broker-pack/build.mjs
node examples/casdoor-oidc-saml-identity-broker-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
