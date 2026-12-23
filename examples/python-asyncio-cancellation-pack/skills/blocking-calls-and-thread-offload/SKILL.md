# Eliminating Event-Loop Blocking Calls in Python asyncio

Calling synchronous `requests.get()`, `time.sleep()`, `psycopg2`, `hashlib.pbkdf2_hmac`, or slow disk I/O directly inside an `async def` coroutine freezes EVERY coroutine on the event loop.

## Offloading and bounding concurrency

- Offload unavoidable synchronous blocking libraries cleanly via `await asyncio.to_thread(blocking_fn, *args)` (uses the default `ThreadPoolExecutor`) or a dedicated `ProcessPoolExecutor` via `loop.run_in_executor` for CPU-bound Python work that holds the GIL.
- Always bound fan-out concurrency with `asyncio.Semaphore(limit)` (for example max 20 in-flight upstream requests) rather than spawning 10,000 concurrent tasks that exhaust sockets and database connection pools.
- Enable `PYTHONASYNCIODEBUG=1` (or `loop.set_debug(True)` with `loop.slow_callback_duration = 0.05`) in staging/CI tests to log warnings whenever any callback blocks the event loop longer than 50ms or any coroutine was created and never awaited.
