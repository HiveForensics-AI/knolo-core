---
name: maxctrl-and-tls-rest-api-hardening
description: Secure the MaxScale REST admin interface and drain nodes cleanly during maintenance.
---
# maxctrl Operations, Client TLS & REST API Hardening

## Operational Guidance
- Bind admin_host=127.0.0.1 with TLS enabled, replace the default admin password immediately, and manage drains via maxctrl set server maintenance.
- Enable ssl=required on client listeners and backend server definitions so database credentials and result sets stay encrypted end-to-end.
