---
name: metadata-ssd-separation-and-rpc-security
description: Place Garage LMDB/SQLite metadata on low-latency SSDs separate from bulk data and secure inter-node RPC secrets.
---
# Metadata SSD Isolation & Encrypted Inter-Node RPC

## Operational Guidance
- Store metadata_dir on fast local NVMe/SSD (db_engine = lmdb with metadata_fsync = true) separate from spinning-disk data_dir so CRDT metadata merges and S3 listing queries stay fast under heavy bulk writes.
- Generate a 32-byte hex rpc_secret (openssl rand -hex 32), restrict rpc_bind_addr to a private WireGuard/VPC interface, and never expose Garage's Admin API port publicly.
