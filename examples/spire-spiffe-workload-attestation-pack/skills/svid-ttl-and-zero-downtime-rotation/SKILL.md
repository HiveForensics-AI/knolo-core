---
name: svid-ttl-and-zero-downtime-rotation
description: Set short X.509-SVID and JWT-SVID lifetimes and watch the Workload API stream for zero-downtime mTLS certificate rotation.
---
# Short-Lived X.509/JWT SVID Rotation & Grace Windows

## Operational Guidance
- Issue X.509-SVIDs with `default_x509_svid_ttl = "1h"` and JWT-SVIDs with `5m` TTL so SPIRE Agents automatically rotate credentials at half-life (`30m`) before expiry without relying on CRL distribution.
- Stream certificate updates through `X509Source` or Envoy SDS (`envoy_sds`) rather than reading static PEM files at startup, and alert when `spire_agent_svid_rotation_errors` rises before the 50% safety margin expires.
