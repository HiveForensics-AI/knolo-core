---
name: scram-sha256-auth-and-num-init-children-sizing
description: Use SCRAM-SHA-256 with pool_key decryption and size num_init_children against PostgreSQL max_connections.
---
# SCRAM-SHA-256 Authentication & Child Process Capacity Sizing

## Operational Guidance
- Enable enable_pool_hba=on with scram-sha-256 authentication and store encrypted credentials in pool_passwd with a host-restricted .pgpoolkey (chmod 0600) instead of MD5 or trust auth.
- Keep num_init_children * max_pool strictly below PostgreSQL max_connections (reserving slots for superuser and replication connections) so connection storms never exhaust backend processes.
