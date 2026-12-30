---
name: isolated-runners-and-ssh-key-scoping
description: Execute Semaphore UI Ansible/OpenTofu jobs on isolated remote runners segmented by network zone.
---
# Network-Segmented Remote Runners & Scoped SSH/Vault Keys

## Operational Guidance
- Deploy Semaphore UI remote runners inside target private subnets/VPCs (tagged by environment) instead of granting the central web server direct SSH/admin access across every production network.
- Store SSH private keys, Ansible Vault passwords, and cloud credentials per Project in Semaphore's encrypted Key Store backed by an immutable SEMAPHORE_ACCESS_KEY_ENCRYPTION secret escrowed offline.
