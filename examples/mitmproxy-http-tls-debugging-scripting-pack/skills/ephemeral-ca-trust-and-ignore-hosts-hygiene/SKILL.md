---
name: ephemeral-ca-trust-and-ignore-hosts-hygiene
description: Scope mitmproxy CA certificates strictly to dev/test environments and bypass cert-pinned domains via --ignore-hosts.
---
# Isolated Dev CA Trust & Pinned-Host Bypass Rules

## Operational Guidance
- Never install mitmproxy's ~/.mitmproxy/mitmproxy-ca-cert.pem into production OS trust stores or share the private key; pass SSL_CERT_FILE/REQUESTS_CA_BUNDLE/NODE_EXTRA_CA_CERTS per test process instead.
- Use --ignore-hosts regex patterns for certificate-pinned telemetry or auth domains so irrelevant background traffic passes untouched without generating spurious TLS handshake errors.
