# WireGuard Multi-Region Overlay, PersistentKeepalive, MTU 1420 Tuning & Key Rotation Pack

Original Apache-2.0 engineering runbook covering WireGuard kernel module vs BoringTun sizing, MTU clamping, AllowedIPs routing safety, and zero-downtime key rotation.

## Included Skills
- `mtu-pmtu-and-allowedips-routing` - WireGuard MTU 1420/1280 Tuning & AllowedIPs Safety
- `preshared-keys-and-zero-downtime-rotation` - Post-Quantum PresharedKeys & Staged Key Rotation
- `keepalive-nat-and-handshake-monitoring` - NAT PersistentKeepalive & Handshake Freshness Alerts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 70b66f1bb472c25097fc186a4cec302a24185a41226c22fa93ebd95348fef62f`)
- Verified `stateRoot`: `sha256-93cbe6a1b2b6d7a04cdb09fda1c472b27003286160eb2b0b80e5ad8f45b8d518`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/wireguard-boring-tun-bird-bgp-multi-region-pack/build.mjs
node examples/wireguard-boring-tun-bird-bgp-multi-region-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
