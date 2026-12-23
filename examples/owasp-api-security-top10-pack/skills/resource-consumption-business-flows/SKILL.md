# Resource Consumption and Sensitive Business Flows (API4, API6)

APIs routinely fail under adversarial volume or automated abuse of legitimate business workflows even when authentication works.

## Execution, payload, and pagination ceilings (API4:2023)

- Enforce hard upper bounds on request body size, multipart part counts, JSON nesting depth, decompression expansion ratios (gzip/brotli zip bombs), and GraphQL query depth/alias count before deserialization.
- Clamp pagination limits server-side (`limit = Math.min(requested, 100)`) and require cursor pagination on large tables to prevent deep `OFFSET` full-table scans.
- Apply separate rate limits and concurrency semaphores for CPU-heavy or billable endpoints (PDF rendering, LLM inference, SMS/email dispatch, password hashing, regex search).
- Set explicit upstream socket, header, and total request timeouts so slow-body clients cannot exhaust worker pools.

## Sensitive business flows (API6:2023)

- Protect high-value state transitions (checkout, coupon redemption, inventory reservation, referral bonuses, seat allocation) with idempotency keys and database-level atomic conditional updates (`UPDATE inventory SET qty = qty - 1 WHERE sku = $1 AND qty > 0`).
- Prevent race-condition double spends by wrapping read-check-write sequences in serializable transactions or `SELECT ... FOR UPDATE` row locks rather than in-memory mutexes that fail across horizontal replicas.
