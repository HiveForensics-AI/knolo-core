---
name: router-mode-strict-subnets-and-ed25519
description: Prefer tinc 1.1 Ed25519 host keys in router mode with StrictSubnets=yes to prevent unauthorized route injection.
---
# tinc 1.1 Ed25519 Keys, Router Mode & StrictSubnets Defense

## Operational Guidance
- Deploy tinc 1.1 (Ed25519 + ChaCha20-Poly1305 SPTPS) in Mode = router rather than switch unless L2 broadcast is strictly necessary, avoiding ARP broadcast storms across WAN links.
- Enable StrictSubnets = yes and TunnelServer = yes on hub nodes where appropriate so a compromised leaf node cannot advertise arbitrary hijacked CIDRs into the mesh.
