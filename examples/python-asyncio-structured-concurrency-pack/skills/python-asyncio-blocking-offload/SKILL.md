---
name: python-asyncio-blocking-offload
description: Preventing event-loop freezes by isolating sync SDKs via asyncio.to_thread and bounding concurrency with asyncio.Semaphore.
---

# Python Asyncio Blocking Isolation, to_thread & Bounded Semaphores

## Loop Responsiveness & Backpressure
- Never call `time.sleep()`, synchronous `requests`, blocking DB drivers, or heavy disk I/O directly inside `async def`; offload blocking calls with `await asyncio.to_thread(...)` and heavy CPU work to a `ProcessPoolExecutor`.
- Bound concurrent fan-out with `asyncio.Semaphore(n)` and `asyncio.Queue(maxsize=k)` instead of unconstrained `asyncio.gather(*thousands_of_coros)`.
