# Memcached Ketama Consistent Hashing & Connection Pooling

## Operational Rules
- Configure every application client with identical Ketama consistent hashing server lists and weights so adding or removing a node remaps only `1/N` of keys instead of causing a fleet-wide cold cache storm.
- Enforce strict short client connect and read timeouts (for example 50 ms to 150 ms) with circuit breaking so a degraded Memcached node degrades gracefully to cache-miss fallback rather than piling up request threads.
- Reuse persistent TCP connections (or binary/meta protocol pipelining via `mg`/`ms`) instead of opening a fresh socket per request, which quickly exhausts ephemeral ports and `maxconns`.
- Disable UDP ports (`-U 0`) and bind Memcached strictly to private VPC/loopback interfaces or TLS (`-Z`) to eliminate amplification and unauthorized data exposure risks.

## Verification Checklist
- Confirm `-U 0` is active and Memcached is unreachable from public subnets.
- Verify `curr_connections` and `listen_disabled_num` show zero connection exhaustion events.\n