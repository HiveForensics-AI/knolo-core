---
name: zero-trust-meshtrafficpermission-and-mtls
description: Enable Kuma built-in/Vault mTLS backends and enforce explicit allow-only MeshTrafficPermission policies.
---
# mTLS CA Integration & Explicit MeshTrafficPermission Rules

## Operational Guidance
- Back Kuma Mesh mTLS with cert-manager or Vault/OpenBao intermediate CAs (with short leaf certificate TTLs such as 24h) rather than relying solely on ephemeral self-signed certs in production.
- Replace the default allow-all MeshTrafficPermission with explicit targetRef allow policies per MeshService/dataplane subset after validating live service-to-service dependencies via MeshMetric/OTel telemetry.
