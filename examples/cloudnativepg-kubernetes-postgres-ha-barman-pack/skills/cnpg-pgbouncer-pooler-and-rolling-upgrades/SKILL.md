---
name: cnpg-pgbouncer-pooler-and-rolling-upgrades
description: Front CNPG clusters with dedicated read-write/read-only Pooler CRDs and perform supervised major upgrades.
---
# CNPG PgBouncer Pooler CRDs & Safe Rolling Upgrades

## Operational Guidance
- Deploy separate CNPG Pooler CRDs targeting type: rw and type: ro Services in transaction pooling mode with max_client_conn and default_pool_size matched to PostgreSQL max_connections.
- Use primaryUpdateStrategy: supervised for critical production clusters so replicas upgrade first and primary switchover runs during an approved maintenance window.
