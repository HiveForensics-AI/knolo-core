---
name: ruby-puma-threads-workers-and-gvl
description: Optimize Puma throughput and tail latency in Ruby by sizing threads to 3-5 per worker, monitoring GVL wait time, and preloading apps safely.
---
# Puma Concurrency & GVL Contention Tuning

## Concurrency Rules
- Keep `RAILS_MAX_THREADS` / Puma thread count modest (`3–5` threads per worker process; set `min == max`) rather than 16+, because higher thread counts under Ruby's Global VM Lock (GVL) amplify tail latency on CPU/rendering work.
- Scale primarily with Puma clustered workers (`WEB_CONCURRENCY`) sized to container CPU cores and RAM, using `preload_app!` to maximize Copy-on-Write (CoW) memory sharing across forked workers.
- Always close/reconnect database, Redis, and Memcached connections in `before_fork` / `on_worker_boot` so forked workers never share sockets.
