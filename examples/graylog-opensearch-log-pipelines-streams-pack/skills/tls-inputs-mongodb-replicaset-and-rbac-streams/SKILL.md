---
name: tls-inputs-mongodb-replicaset-and-rbac-streams
description: Secure Graylog inputs with TLS, back metadata with a MongoDB replica set, and isolate teams via Streams.
---
# TLS Log Ingestion, MongoDB HA & Stream-Based RBAC

## Operational Guidance
- Enable TLS on Beats, GELF, and Syslog inputs and back Graylog configuration metadata with a 3-node MongoDB replica set (plus scheduled mongodump backups).
- Use Graylog Streams paired with OIDC/LDAP team roles so application developers search only their service logs while security analysts access full audit trails.
