---
name: worker-mode-and-memory-leak-guards
description: Run Laravel Octane or Symfony Runtime in persistent worker mode without cross-request state leaks.
---
# FrankenPHP Worker Mode & Max-Requests Memory Hygiene

## Operational Guidance
- Reset request-scoped singletons, database transactions, and superglobal state between worker iterations, and configure MAX_REQUESTS (e.g., 500-2000) to recycle workers cleanly.
- Size num_threads and worker counts to available CPU cores and database connection pool ceilings rather than over-spawning threads under PHP-FPM habits.
