# VTTablet Connection Pools, Transaction Mode & Online DDL

## Protecting Underlying MySQL Instances
- Size VTTablet `--queryserver-config-pool-size` (read pool) and `--queryserver-config-transaction-cap` (write/tx pool) conservatively to match each shard's MySQL CPU/IOPS budget, and enforce `--queryserver-config-max-result-size` + `--queryserver-config-query-timeout` so runaway scans fail fast.
- Keep VTGate `transaction_mode=SINGLE` (default) for sharded OLTP paths unless an explicit, audited 2PC workflow is required; cross-shard multi-writes fail closed instead of silently creating partial commits.
- Execute schema migrations through Vitess Online DDL (`ALTER VITESS_MIGRATION` with `strategy='vitess'`) so VReplication performs throttled, revertible shadow-table cutovers without locking production writes.\n