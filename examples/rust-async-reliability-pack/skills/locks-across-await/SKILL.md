# Locks Across `.await` Points

## Rule

Never hold a `std::sync::MutexGuard` or `std::sync::RwLockGuard` across an `.await` boundary. Blocking locks stall the Tokio worker thread and can deadlock the entire executor when another task on the same thread waits for the lock.

## Choosing the Right Lock

- Prefer `std::sync::Mutex` (or `parking_lot::Mutex`) for short, in-memory critical sections that never `.await` or perform I/O.
- Drop the guard explicitly inside a narrow block before calling `.await`.
- Use `tokio::sync::Mutex` only when a guard must truly span an `.await` point (for example, serializing access to an async stream or connection).

## Deadlock Prevention

1. Enforce a strict global lock acquisition order across every code path.
2. Clone or copy the small value you need while holding the lock, release the guard, then `.await`.
3. Enable `clippy::await_holding_lock` and `clippy::await_holding_refcell_ref` in CI so regressions fail the build immediately.
4. Keep critical sections free of unbounded iteration, network calls, and blocking filesystem operations.
