---
name: systemd-sandboxing-and-least-privilege-binds
description: Run rathole under a dedicated unprivileged systemd service with restricted bind_addr scopes.
---
# Unprivileged systemd Sandboxing & Loopback Bind Hygiene

## Operational Guidance
- Bind exposed services on the relay server to 127.0.0.1:<port> behind Caddy/NGINX for TLS termination and WAF protection, exposing only the encrypted control port publicly.
- Harden the rathole systemd unit with DynamicUser=true, ProtectSystem=strict, NoNewPrivileges=true, and chmod 0600 on TOML files containing Noise private keys and tokens.
