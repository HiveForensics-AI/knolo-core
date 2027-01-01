# OpenConnect Server (ocserv) TLS/DTLS VPN, PAM/RADIUS Auth, Split-Routing & Failover Pack

Original Apache-2.0 engineering runbook covering ocserv DTLS UDP acceleration, certificate+OTP MFA authentication, per-group split routing, and occtl session operations.

## Included Skills
- `dtls-udp-acceleration-and-tls-priorities` - DTLS 1.2 UDP Tunneling & GnuTLS Cipher Hardening
- `certificate-plus-totp-and-group-profiles` - Client Certificates, RADIUS/TOTP MFA & Per-Group Policies
- `occtl-inspection-and-cgroup-isolation` - occtl Live Session Operations & Worker Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 683918ad73f4d81070c5300956c0a4d0c20f18825b5378f14dc828b97af8ca99`)
- Verified `stateRoot`: `sha256-81b0ebe2f61986d82d2158870f7baa62dbf00c6e8513ecbe9367c8a77470c058`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ocserv-openconnect-dtls-radius-vpn-pack/build.mjs
node examples/ocserv-openconnect-dtls-radius-vpn-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
