# Connection Pooling and Limits

## Hazard

Each PostgreSQL connection is a process with its own memory, so an
application fleet that opens thousands of connections spends RAM on idle
backends and CPU on context switching while throughput falls. The failure
looks like a slow database but is an arithmetic problem: connections are
not threads, and more of them past a small multiple of core count makes
every query slower.

## Checklist

1. Count states in `pg_stat_activity` before raising `max_connections`:
   if most backends are `idle`, the pool is too big or leaking, and raising
   the server limit hides the leak while worsening the memory pressure.
2. Size the active pool near `2 x cores + effective spindle count` for the
   primary workload and queue in the pooler instead of in the database.
   Queued requests in a pooler are cheap; queued backends are not.
3. Put a transaction-mode pooler (for example PgBouncer
   `pool_mode = transaction`) in front of high-fan-out services, and audit
   for session-level features it breaks: prepared statements, advisory
   locks, `SET` state, and temporary tables.
4. Set `statement_timeout` and `idle_in_transaction_session_timeout` per
   role. Unlimited statements are how one reporting query becomes an
   incident; the timeout is the guardrail that makes pooling survivable.
5. Budget memory as `max_connections x work_mem` worst case plus
   `shared_buffers`. If that product exceeds RAM, the configuration is a
   promise the machine cannot keep under load, regardless of averages.
