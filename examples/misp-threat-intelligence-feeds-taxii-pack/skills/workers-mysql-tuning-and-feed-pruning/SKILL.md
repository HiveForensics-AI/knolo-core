---
name: workers-mysql-tuning-and-feed-pruning
description: Scale MISP background workers cleanly over Redis/MySQL and prune stale low-value feed correlations.
---
# Background Worker Scaling & Correlation Engine Hygiene

## Operational Guidance
- Disable correlation on high-noise commodity feeds where appropriate and monitor MySQL correlations table growth so large feed ingests never stall MISP UI searches or PyMISP API queries.
- Keep MISP patched promptly on security advisories, lock the web interface behind SSO/VPN, and schedule encrypted MySQL backups plus configuration exports.
