# Map Lookup Null Checks and Concurrency Safety

Map values live in kernel memory shared concurrently across CPUs and user space; missing null checks or racy updates trigger verifier errors or silent data corruption.

## Null-checking and map value bounds

- Check `if (!val) return ...;` immediately after every `bpf_map_lookup_elem` call before dereferencing or passing `val` to another helper (`PTR_TO_MAP_VALUE_OR_NULL` narrows to `PTR_TO_MAP_VALUE` only after the null branch).
- Always initialize every padding byte of map keys (use `struct key k = {};` or `__builtin_memset(&k, 0, sizeof(k))`) so uninitialized stack bytes neither leak kernel stack memory nor cause spurious hash-map misses.

## Concurrency patterns

- Prefer `BPF_MAP_TYPE_PERCPU_HASH` or `BPF_MAP_TYPE_PERCPU_ARRAY` for high-rate counters and histograms so CPUs never contend on cache lines; aggregate across CPUs in user space.
- For shared cross-CPU counters in regular maps, use `__sync_fetch_and_add(&val->count, 1)` (BPF atomic instructions) rather than plain `val->count++`.
- When updating multiple fields atomically inside a map value, embed `struct bpf_spin_lock lock;` in the value struct and acquire/release with `bpf_spin_lock` / `bpf_spin_unlock` without calling any other helpers or branching out while holding the lock.
