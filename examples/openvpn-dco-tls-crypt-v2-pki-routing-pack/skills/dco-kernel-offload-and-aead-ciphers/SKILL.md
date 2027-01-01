---
name: dco-kernel-offload-and-aead-ciphers
description: Enable Linux ovpn-dco kernel data plane and modern AES-256-GCM / CHACHA20-POLY1305 cipher negotiation.
---
# OpenVPN 2.6 DCO Kernel Offload & AEAD Ciphers

## Operational Guidance
- Restrict data-ciphers to AES-256-GCM:AES-128-GCM:CHACHA20-POLY1305 and remove deprecated comp-lzo/compress directives to stay DCO-compatible and avoid VORACLE side-channels.
- Verify DCO activation in journald logs and disable user-space fragment/mssfix options that force fallback out of kernel offload.
