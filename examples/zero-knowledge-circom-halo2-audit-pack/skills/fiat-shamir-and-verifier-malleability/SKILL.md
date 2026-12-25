---
name: fiat-shamir-and-verifier-malleability
description: Bind all public inputs into Fiat-Shamir transcripts and reject malleable Groth16 proof/public-input scalars on-chain.
---
# Fiat-Shamir Transcript Completeness & On-Chain Verifier Checks

## Transcript & Verifier Hardening
- Absorb the domain separator, circuit commitment, and every public input into the Fiat-Shamir hash transcript before squeezing any verifier challenge to prevent Frozen Heart forgery.
- In Solidity Groth16 verifiers, enforce that every public input scalar is strictly `< SNARK_SCALAR_FIELD` and track nullifiers derived inside the circuit (never raw proof bytes, which are malleable under curve point negation).
