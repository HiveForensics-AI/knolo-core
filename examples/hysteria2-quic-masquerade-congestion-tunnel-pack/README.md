# Hysteria 2 QUIC/Brutal Encrypted Tunnel, TLS Masquerade, Per-User Auth, ACL Rules & UDP Kernel Tuning Pack

Original Apache-2.0 engineering runbook covering Hysteria 2 QUIC TLS masquerading, UDP socket buffer sysctls, outbound ACL private-IP blocking, and per-user bandwidth caps.

## Included Skills
- `tls-masquerade-and-per-user-auth-backends` - TLS Certificate Hygiene, Masquerade & Per-User Auth
- `outbound-acl-ssrf-and-bandwidth-ceilings` - Outbound ACL Private-IP Rejects & Brutal Bandwidth Caps
- `linux-udp-rmem-wmem-and-traffic-stats` - Linux QUIC UDP Buffer Tuning & Loopback Traffic Stats

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8eed309678c3ea69bf9ecef4f9cef0005061fbb13bf5cdf39fc30515e47821b8`)
- Verified `stateRoot`: `sha256-db169b556dc6c926fa6d5aee75328d0a01f129b9f893e950f8b64407182464af`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/hysteria2-quic-masquerade-congestion-tunnel-pack/build.mjs
node examples/hysteria2-quic-masquerade-congestion-tunnel-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
