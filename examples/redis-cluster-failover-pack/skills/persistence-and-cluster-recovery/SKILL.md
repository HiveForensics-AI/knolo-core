# Persistence Modes and Cluster Recovery Rules

Decide upfront whether a single unreachable slot should halt the whole cluster or degrade gracefully.

## Durability and availability trade-offs

- Set `cluster-require-full-coverage no` when applications can tolerate partial keyspace availability while one shard is being recovered (default `yes` takes ALL 16,384 slots offline if even 1 slot lacks a healthy primary!).
- For durable workloads, enable `appendonly yes` with `appendfsync everysec` and `aof-use-rdb-preamble yes` (caps potential crash loss to ~1 second of writes while keeping restart reload speed fast).
- Verify `redis-cli --cluster check <host>:<port>` after every topology change or resharding; NEVER blindly run `redis-cli --cluster fix` without first inspecting which node holds authoritative data for `migrating`/`importing` slots!
