# Linux WireGuard Gateway Hardening, MSS Clamping, Dual-Stack NAT & Key Rotation Pack

Original Apache-2.0 engineering runbook covering WireGuard MTU/MSS clamping, nftables forward-chain egress isolation, preshared keys, and automated peer pruning.

## Included Skills
- `mtu-mss-clamping-and-preshared-keys` - MTU 1420 / TCP MSS Clamping & Post-Quantum Preshared Keys
- `egress-isolation-and-peer-lifecycle` - Default-Deny nftables Forwarding & Automated Stale Peer Pruning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 673099c23d16032a2dbc5930d3c1b16b79c164ab82dab3ad79c27fb087edf60d`)
- Verified `stateRoot`: `sha256-7811ce11f5b10cc59ad6790c13941b945d9993af12404e98d63644106bfa5c84`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/wireguard-nftables-egress-nat-hardening-pack/build.mjs
node examples/wireguard-nftables-egress-nat-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
