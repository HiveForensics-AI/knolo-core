# strongSwan IKEv2 IPsec Site-to-Site Tunnels, Swanctl Declarative Configs & XFRM Routing Knowledge Pack

Original Apache-2.0 engineering runbook covering strongSwan swanctl.conf modern AEAD ciphers, route-based XFRM interfaces, DPD dead-peer failover, and cert auth.

## Included Skills
- `swanctl-ikev2-and-modern-aead-ciphers` - Declarative swanctl.conf & Modern IKEv2 AEAD Proposals
- `route-based-xfrm-interfaces-and-bgp` - Route-Based XFRM Interfaces & Dynamic BGP Failover
- `dpd-rekey-margins-and-metrics` - DPD Fast Recovery, Rekey Jitter & Tunnel Telemetry

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1de64459de1d568b7d5e3529953b95aaa79c215877e68b54ed0807cfa071325c`)
- Verified `stateRoot`: `sha256-155c341a05d7f77f2127583d867597e0a39ab0a5b48b0ee57128f03d82af0e2d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/strongswan-ikev2-ipsec-site-to-site-pack/build.mjs
node examples/strongswan-ikev2-ipsec-site-to-site-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
