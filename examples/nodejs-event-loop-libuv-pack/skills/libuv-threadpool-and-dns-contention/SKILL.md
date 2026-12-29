# libuv Threadpool Contention (`UV_THREADPOOL_SIZE`)

Network sockets (`net`, `http`, `tls`, `dgram`) use OS async kernel mechanisms (`epoll`, `kqueue`, `IOCP`) and do NOT occupy libuv worker threads — EXCEPT DNS resolution via `dns.lookup()`!

## Operations competing for the default 4-thread pool

- By default, `UV_THREADPOOL_SIZE=4` is shared across ALL of:
  1. `dns.lookup()` (used implicitly by `http.request`, `fetch`, database drivers!) — wraps blocking POSIX `getaddrinfo(3)`.
  2. Async `fs.*` operations.
  3. Async `crypto` operations (`pbkdf2`, `scrypt`, `randomBytes`, `generateKeyPair`).
  4. Async `zlib` compression/decompression (`gzip`, `brotli`).
- A slow/failing DNS server or 4 concurrent `crypto.scrypt` password hashes stalls EVERY `fs.readFile` and EVERY new outbound HTTP connection across the entire Node process!

## Proven mitigations

- Increase `UV_THREADPOOL_SIZE` (up to `1024`, commonly `8`–`32` matched to workload and CPU cores) BEFORE the first threadpool call (set in process env, not dynamically after startup).
- Cache DNS lookups or use `dns.resolve*()` (async c-ares UDP queries that bypass the libuv threadpool) when making high-churn outbound requests, and offload heavy CPU-bound tasks (image encoding, large JSON/regex parsing, Argon2) to `worker_threads`.
