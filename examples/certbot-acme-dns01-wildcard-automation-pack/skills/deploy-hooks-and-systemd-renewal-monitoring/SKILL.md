---
name: deploy-hooks-and-systemd-renewal-monitoring
description: Trigger service reloads cleanly via --deploy-hook and monitor certificate expiry independently of renewal timers.
---
# Atomic --deploy-hook Reloads & Expiry Monitoring

## Operational Guidance
- Use --deploy-hook 'systemctl reload nginx' (or haproxy PEM bundle assembly scripts) so services reload only when a certificate actually renews, verifying hooks with certbot renew --dry-run.
- Monitor live TLS endpoints externally (Blackbox Exporter / Uptime Kuma) alerting at <=21 days remaining so broken DNS credentials or systemd timer failures surface weeks before expiration.
