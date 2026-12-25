---
name: tls-mtls-dual-bundle-rotation
description: Rotating root/intermediate CAs without downtime using three-phase DualBundleRotation and automated leaf renewal at 2/3 lifetime.
---

# mTLS DualBundleRotation, Overlapping Trust Anchors & Automated Renewal

## Three-Phase CA Rotation
- Never swap a root or intermediate CA in one step: execute DualBundleRotation in three distinct phases: (1) distribute the trust bundle containing both Old CA and New CA to every verifier; (2) issue and roll out leaf certificates signed by New CA; (3) remove Old CA only after 100% of active leaves and cached sessions have aged out.
- Automate leaf certificate renewal at <= 66% of validity lifetime (e.g., renew 24h SPIFFE/SPIRE SVIDs at 12h; renew 90-day ACME leaves at 60 days) and alert on `min(cert_not_after - now)`.
