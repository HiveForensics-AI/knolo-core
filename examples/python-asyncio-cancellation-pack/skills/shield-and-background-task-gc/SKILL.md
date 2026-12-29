# The Background Task GC Trap and `asyncio.shield()` Pitfalls

CPython's event loop holds ONLY a weak reference to tasks created with `asyncio.create_task()` — unreferenced fire-and-forget tasks can vanish silently mid-execution when garbage collection runs!

## Preventing silent task disappearance

- ALWAYS keep a strong reference to background tasks until they finish using a module/service-level set:
  ```python
  background_tasks: set[asyncio.Task] = set()
  task = asyncio.create_task(work())
  background_tasks.add(task)
  task.add_done_callback(background_tasks.discard)
  ```
- Retrieve exceptions from done background tasks (via a done callback calling `task.exception()` when not cancelled) so unhandled errors do not only emit late `Task exception was never retrieved` warnings.

## Using `asyncio.shield()` safely

- Remember `asyncio.shield(coro)` STILL raises `CancelledError` in the caller when the caller is cancelled — it shields only the inner task! Always pass an already-created `Task` (retained in a strong reference set!) into `asyncio.shield(task)` so the inner task is neither GC'd nor leaked unobserved after the caller cancels.
