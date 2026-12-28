---
name: memorystore-psc-ha-and-transit-encryption
description: Harden Google Cloud Memorystore for Valkey/Redis with multi-zone HA, Private Service Connect, in-transit TLS, and IAM/AUTH authentication.
---
# HA Topology, PSC & Security

## Availability & Security
- Always provision production workloads with **Standard Tier** (or Memorystore Cluster with `replicaCount >= 1` across multiple zones) so zone outages and Google maintenance patches fail over automatically without cold-cache stampedes.
- Connect GKE/Cloud Run/Compute Engine via **Private Service Connect (PSC)** (avoiding legacy VPC Peering IP exhaustion) with **In-Transit Encryption (TLS)** and **AUTH / IAM Authentication** enabled.
- Verify client drivers support cluster topology refresh (for Memorystore Cluster) and exponential backoff reconnects during planned maintenance failovers.
