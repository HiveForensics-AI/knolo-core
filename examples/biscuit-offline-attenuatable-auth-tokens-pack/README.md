# Eclipse Biscuit Cryptographic Offline-Attenuatable Authorization Tokens, Datalog Caveats & Revocation Knowledge Pack

Original Apache-2.0 engineering runbook covering Biscuit Ed25519 root-key delegation, client-side token attenuation with Datalog checks, and revocation-ID management.

## Included Skills
- `offline-attenuation-and-datalog-blocks` - Offline Capability Attenuation & Safe Datalog Block Design
- `authorizer-policy-order-and-limits` - Authorizer Policy Ordering & Datalog Execution Budgets
- `revocation-ids-and-root-key-rotation` - Revocation-ID Tracking & Multi-Key Ed25519 Root Rotation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 79dc472845a458a8e573d99bdcee4443bb32be089dbbc483823e1741198536ff`)
- Verified `stateRoot`: `sha256-d42ebe0113999a831d41b3569769e97d33550e126f0118a2dd6f453d3c7f7a45`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/biscuit-offline-attenuatable-auth-tokens-pack/build.mjs
node examples/biscuit-offline-attenuatable-auth-tokens-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
