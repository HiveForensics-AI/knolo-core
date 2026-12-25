---
name: python-asyncio-taskgroup-refs
description: Preventing silently GC-dropped background tasks with StrongTaskReference sets and Python 3.11+ asyncio.TaskGroup.
---

# Python asyncio.TaskGroup & StrongTaskReference Garbage-Collection Safety

## Structured Concurrency Invariants
- The event loop keeps only weak references to tasks created via `asyncio.create_task()`; always store tasks in a StrongTaskReference set (`background_tasks.add(task); task.add_done_callback(background_tasks.discard)`) or prefer `async with asyncio.TaskGroup():` so tasks cannot be garbage-collected mid-flight.
- Never swallow `asyncio.CancelledError` inside bare `except Exception:` / `except BaseException:` handlers without re-raising after cleanup, or timeouts and shutdowns will hang.
