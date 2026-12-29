# `asyncio.CancelledError` Semantics and Cleanup Safety

Since Python 3.8, `asyncio.CancelledError` inherits from `BaseException` (NOT `Exception`), specifically so ordinary `except Exception:` blocks do not accidentally swallow task cancellation.

## Rules that prevent wedged timeouts and hangs

- NEVER catch `CancelledError` (or bare `except:`) and silently return or ignore it without re-raising — swallowing cancellation breaks `asyncio.timeout()`, `asyncio.wait_for()`, and `TaskGroup` shutdown completely!
- Perform fast async resource cleanup inside `try: ... finally:` (or `except asyncio.CancelledError: await cleanup(); raise`) and remember that an `await` inside a `finally` block can ITSELF be cancelled if a second cancel arrives; keep cleanup bounded with a short `asyncio.timeout(...)`.
- Beware `task.cancelling()` / `task.uncancel()` (Python 3.11+): only structured primitives like `asyncio.timeout()` should call `uncancel()` for their own cancellation; application code should almost never suppress an external cancel request.
