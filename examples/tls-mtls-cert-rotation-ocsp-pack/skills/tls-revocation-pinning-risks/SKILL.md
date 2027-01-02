---
name: tls-revocation-pinning-risks
description: Replacing flaky online OCSP/CRL fetches with short-lived certificates and safe backup-key SPKI pinning.
---

# Short-Lived Certs Over CRL/OCSP & Avoiding Brittle Leaf Pinning

## Revocation & Pinning Resilience
- For internal mTLS meshes, prefer short-lived auto-rotated certificates (hours to days) over brittle online OCSP/CRL checks that fail open or cause outages when the responder hiccups.
- Never pin a single leaf certificate in mobile or embedded clients without an offline backup key pin and an emergency remote pin-update path.
