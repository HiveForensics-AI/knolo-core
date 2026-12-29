# `asyncio.TaskGroup` Structured Concurrency and `except*`

`asyncio.TaskGroup` (Python 3.11+) guarantees that no child task outlives its enclosing `async with` block and that any child failure promptly cancels all sibling tasks.

## Operating `TaskGroup` without surprises

- If ANY task inside a `TaskGroup` raises an unhandled exception (other than `CancelledError`), the `TaskGroup` cancels ALL remaining sibling tasks, awaits their clean exit, and raises an `ExceptionGroup` (or `BaseExceptionGroup`) wrapping all child failures.
- Handle `TaskGroup` errors with Python 3.11+ `except* MyError as eg:` syntax rather than plain `except MyError:`, because plain `except MyError:` will NOT catch `ExceptionGroup([MyError(...)])`!
- Avoid `asyncio.gather(..., return_exceptions=False)` when you need sibling cancellation on first failure: `gather` leaves remaining sibling tasks running in the background after the first error propagates to the caller!
