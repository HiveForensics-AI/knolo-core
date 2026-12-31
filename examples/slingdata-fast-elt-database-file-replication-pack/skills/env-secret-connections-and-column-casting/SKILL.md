---
name: env-secret-connections-and-column-casting
description: Inject Sling connection URIs via environment variables and pin column_casing/column_types against schema drift.
---
# Secret-Free Connections & Explicit Column Type Guardrails

## Operational Guidance
- Provide database/cloud connection credentials exclusively via environment variables (POSTGRES_URL, S3_CONN) in CI/Kubernetes rather than storing plaintext ~/.sling/env.yaml files in repositories.
- Set explicit target_options (column_casing: snake, add_new_columns: true, table_ddl/column_types overrides) so numeric/decimal precision and JSONB fields survive cross-engine loads intact.
