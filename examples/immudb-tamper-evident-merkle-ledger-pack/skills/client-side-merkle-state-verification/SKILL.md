---
name: client-side-merkle-state-verification
description: Verify immudb VerifiedSet/VerifiedGet responses using persisted client state and ECDSA signing keys.
---
# Client-Side Merkle Proof & Signed Root State Verification

## Operational Guidance
- Start immudb with --signingKey configured and persist client-side state caches across restarts so SDK VerifiedGet and VerifiedSQL calls validate both Merkle inclusion and consistency proofs against prior trusted roots.
- Export periodic signed root hashes to an independent WORM object bucket or external notary log so even a compromised database host cannot rewrite historical transactions undetected.
