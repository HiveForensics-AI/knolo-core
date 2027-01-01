---
name: identity-issuer-cert-manager-rotation
description: Prevent silent mesh-wide mTLS outages when issuer certificates expire.
---
# Automated Trust-Anchor & Identity Issuer Rotation

## Operational Guidance
- Delegate Linkerd identity issuer certificate rotation to cert-manager with a 48h duration and 24h renewBefore, alerting if linkerd_identity_issuer_expiry_timestamp falls below 12 hours.
- Bundle both old and new trust anchors in the trust-roots ConfigMap before rotating root CAs so live proxies verify peer certificates seamlessly.
