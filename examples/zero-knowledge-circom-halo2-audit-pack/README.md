# ZK Circuit Auditing, Under-Constrained Signals & Trusted Setup Hygiene Knowledge Pack

Original Apache-2.0 engineering runbook covering Circom/Halo2 under-constrained witness bugs, field wrap-around range checks, Fiat-Shamir transcript binding, and verifier contract safety.

## Included Skills
- `under-constrained-signals-and-operators` - Under-Constrained Signals, <-- vs <== & Unused Public Inputs
- `field-arithmetic-range-and-aliasing` - Prime Field Wrap-Around, Bit-Length Aliasing & Range Checks
- `fiat-shamir-and-verifier-malleability` - Fiat-Shamir Transcript Completeness & On-Chain Verifier Checks

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2a1a91f32a4d562de7d262a8929bdad58116e9d6e78b1036d2c53377cc31f5a7`)
- Verified `stateRoot`: `sha256-34942fd09183b082847bb031be4ba99b88e5ab21af64943d9cf9b9714663bfcd`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/zero-knowledge-circom-halo2-audit-pack/build.mjs
node examples/zero-knowledge-circom-halo2-audit-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
