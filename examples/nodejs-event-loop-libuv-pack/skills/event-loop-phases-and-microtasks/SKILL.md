# Node.js Event Loop Phases and Microtask Ordering

Node.js runs JavaScript on a single main thread driven by libuv's 6-phase loop (`timers` -> `pending callbacks` -> `idle/prepare` -> `poll` -> `check` -> `close callbacks`), draining microtasks between every C++ -> JS callback transition.

## `process.nextTick` vs Promise microtasks

- `process.nextTick()` callbacks execute BEFORE the Promise microtask queue (`queueMicrotask`, `.then()`), and BOTH queues drain COMPLETELY before libuv advances to the next I/O or timer phase!
- Recursive `process.nextTick` loops (or infinitely chaining resolved Promises) STARVE I/O completely — incoming HTTP sockets, `setTimeout`, and `setImmediate` never run while the microtask queue stays non-empty.
- Prefer `setImmediate()` (runs in the `check` phase AFTER I/O `poll`) when yielding CPU across heavy chunks so pending sockets and timers stay responsive.

## `setTimeout(fn, 0)` vs `setImmediate(fn)`

- At top-level module scope, ordering between `setTimeout(fn, 0)` and `setImmediate(fn)` is non-deterministic because `setTimeout(..., 0)` clamps to `1ms` and depends on process entry timing; inside an I/O callback (during `poll`), `setImmediate` ALWAYS fires before `setTimeout(fn, 0)`.
