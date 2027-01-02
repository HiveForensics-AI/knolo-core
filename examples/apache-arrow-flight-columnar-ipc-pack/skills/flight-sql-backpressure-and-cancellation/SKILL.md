---
name: flight-sql-backpressure-and-cancellation
description: Propagate client cancellation, stream backpressure, and query timeouts in Arrow Flight SQL servers.
---
# Flight SQL Prepared Statements, Backpressure & Cancellation

## Resource & Timeout Governance
- Propagate gRPC context deadlines and cancellation signals directly into the underlying execution engine so abandoned `DoGet` readers stop scanning storage immediately.
- Close prepared statement handles automatically after an idle TTL and cap concurrent open cursors per principal.
