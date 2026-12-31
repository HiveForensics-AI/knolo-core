---
name: mtls-auth-and-allow-ports-isolation
description: Require mutual TLS certificates, OIDC/token auth, and strict allowPorts ranges on frps servers.
---
# FRP mTLS Transport, Token/OIDC Auth & Port Allowlists

## Operational Guidance
- Enforce transport.tls.force = true with dedicated CA/client certificates (trustedCaFile, certFile, keyFile) alongside auth.method = 'oidc' or rotated high-entropy tokens in TOML config.
- Restrict allowPorts in frps.toml to the exact port range required and disable the frps dashboard on public interfaces (bind webServer.addr = '127.0.0.1' behind an authenticated reverse proxy).
