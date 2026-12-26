---
name: aspnetcore-async-all-the-way-and-cancellation
description: Prevent .NET ThreadPool starvation and latency cliffs in ASP.NET Core by banning .Result/.Wait() and threading HttpContext.RequestAborted.
---
# Async-All-The-Way & ThreadPool Starvation Prevention

## Concurrency Invariants
- Never block on tasks with `.Result`, `.Wait()`, or `.GetAwaiter().GetResult()` inside `kestrel` / ASP.NET Core request pipelines—sync-over-async exhausts ThreadPool threads and causes cascading 503 timeouts under load.
- Thread `CancellationToken` (`HttpContext.RequestAborted`) from controller/minimal-API endpoints down through EF Core queries and outbound HTTP calls so disconnected clients immediately free server resources.
- Use `ValueTask` only on measured hot paths that complete synchronously most of the time, and never await a `ValueTask` more than once.
