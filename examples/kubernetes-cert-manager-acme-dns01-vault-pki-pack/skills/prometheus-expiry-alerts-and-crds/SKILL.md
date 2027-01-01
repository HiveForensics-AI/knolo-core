---
name: prometheus-expiry-alerts-and-crds
description: Catch stalled ACME challenges weeks before a production certificate expires.
---
# Certificate Expiry SLIs & Safe CRD Upgrades

## Operational Guidance
- Alert on certmanager_certificate_expiration_timestamp_seconds < 14 days and certmanager_certificate_ready_status{condition='False'} == 1.
- Inspect stalled issuance via cmctl status certificate and kubectl describe certificaterequest/order/challenge.
