# FRP Fast Reverse Proxy, mTLS Transport Hardening, Subdomain Routing & High-Availability Tunnel Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering frps/frpc mutual TLS authentication, port allowlists, PROXY protocol client-IP preservation, and systemd/container resilience.

## Included Skills
- `mtls-auth-and-allow-ports-isolation` - FRP mTLS Transport, Token/OIDC Auth & Port Allowlists
- `proxy-protocol-and-stcp-private-tunnels` - PROXY Protocol v2 Client IPs & STCP Private Visitor Tunnels
- `tcp-mux-heartbeats-and-graceful-reconnect` - TCP Mux Keepalive Tuning & Unstable NAT Link Recovery

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: df2c7b98ffeb1f4a9130e77d6d3e4be71587213605dac3af603b7072ded1bcc8`)
- Verified `stateRoot`: `sha256-9c74985ac46a5f81ef6f6d1cda2d443092c7c24c0a788a4c8a2e605368a7d19c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/frp-reverse-tunnel-mtls-proxy-protocol-pack/build.mjs
node examples/frp-reverse-tunnel-mtls-proxy-protocol-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
