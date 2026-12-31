---
name: declarative-ha-and-synchronous-quorum
description: Configure CloudNativePG multi-AZ PostgreSQL clusters with quorum synchronous replication and PodAntiAffinity.
---
# Declarative CNPG Multi-AZ HA & Quorum Synchronous Replication

## Operational Guidance
- Deploy 3-instance CloudNativePG Clusters with podAntiAffinity across availability zones and postgresql.synchronous (method: any, number: 1) when RPO=0 durability is required across primary failovers.
- Keep enableSuperuserAccess: false in production and manage application roles, databases, and extensions declaratively via CNPG Database/Role CRDs and Kubernetes Secrets.
