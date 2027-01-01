# Jitsi Meet Self-Hosted Video Conferencing, JVB UDP/ICE, Coturn TLS & Multi-JVB Octo Pack

Original Apache-2.0 engineering runbook covering Jitsi Prosody JWT auth, Jicofo/JVB UDP 10000 scaling, Coturn TURN/TLS fallback, and Octo multi-bridge cascading.

## Included Skills
- `jvb-udp-ice-and-coturn-tls-fallback` - JVB UDP/10000 Media Path & Coturn TCP/443 Fallback
- `prosody-jwt-auth-and-lobby-hardening` - Prosody Token/JWT Auth & Room Creation Lockdown
- `multi-jvb-octo-and-colibri-metrics` - Horizontal Multi-JVB Scaling & Colibri Prometheus Metrics

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: cdf5a592d8a3fc1fb09be4fa6af7d4950978d6756109bd4cf16674194c0bd811`)
- Verified `stateRoot`: `sha256-1b1accea51415922a1f4df27a763433e5bec918b3e589fdf43df8f4846f51a94`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/jitsi-meet-jvb-coturn-octo-scaling-pack/build.mjs
node examples/jitsi-meet-jvb-coturn-octo-scaling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
