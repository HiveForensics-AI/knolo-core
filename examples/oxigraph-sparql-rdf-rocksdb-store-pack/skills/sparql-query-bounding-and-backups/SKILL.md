---
name: sparql-query-bounding-and-backups
description: Prevent unbounded Cartesian joins in SPARQL queries and schedule consistent Oxigraph hot backups.
---
# SPARQL Cartesian-Join Guardrails & Hot Backup Snapshots

## Operational Guidance
- Rewrite SPARQL queries to bind selective predicates and IRIs early, avoid unbound ?s ?p ?o patterns without LIMIT, and filter language tags/datatypes tightly to prevent memory spikes.
- Use Oxigraph native hot backup tooling (oxigraph backup) rather than copying live RocksDB files directly with cp/rsync so snapshots capture a consistent manifest and SSTable set.
