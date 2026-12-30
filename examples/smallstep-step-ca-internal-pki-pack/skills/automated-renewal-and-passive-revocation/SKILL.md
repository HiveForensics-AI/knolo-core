---
name: automated-renewal-and-passive-revocation
description: Combine 24h certificate lifetimes with systemd renew daemons and passive revocation monitoring.
---
# Zero-Downtime Certificate Renewal & Passive Revocation

## Operational Guidance
- Run `step ca renew --daemon` with `--exec "systemctl reload nginx"` (never restart) so services pick up refreshed 24-hour TLS certificates at 66% lifetime with zero dropped connections.
- Treat short TTLs as passive revocation for routine deprovisioning, and enable `step-ca` CRL/OCSP endpoints only where compliance requires immediate mid-lifetime revocation for longer-lived IoT or appliance certificates.
