---
name: dkim-arc-signing-and-key-rotation
description: Sign outbound mail cleanly with Ed25519+RSA dual selectors and preserve ARC chains on forwarded mail.
---
# DKIM/ARC Signing & Selector Key Rotation

## Operational Guidance
- Configure dkim_signing.conf with sign_authenticated = true, use_domain = header, and selector maps so each domain can rotate 2048-bit RSA keys without downtime.
- Enable arc.conf signing on mailing lists and forwarders so downstream receivers can validate authentication results across hops.
