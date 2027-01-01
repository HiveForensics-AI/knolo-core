---
name: control-sh-diagnostics-and-tls-auth
description: Secure Ignite nodes with authentication/TLS and take consistent online cluster snapshots.
---
# control.sh Operations, Thin-Client TLS & Snapshots

## Operational Guidance
- Enable authenticationEnabled=true, SSLContextFactory for node/thin-client communication, and change the default ignite superuser password immediately.
- Schedule consistent online snapshots via control.sh --snapshot create and verify snapshot check status before upgrades.
