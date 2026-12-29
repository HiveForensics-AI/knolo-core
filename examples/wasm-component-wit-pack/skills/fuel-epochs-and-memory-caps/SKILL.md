# Bounding Untrusted Guest CPU, Memory, and Table Growth

Memory isolation alone does NOT stop a hostile or buggy guest component from entering an infinite `while (true)` loop or calling `memory.grow` until the host process hits OOM.

## Mandatory host resource limiters (Wasmtime / WAMR / Wasmer)

- **CPU bounding**: enable **epoch interruption** (low-overhead background ticker calling `engine.increment_epoch()` with per-store `set_epoch_deadline(ticks)`) OR **fuel metering** (`consume_fuel(true)` + `store.set_fuel(budget)`) so infinite loops trap cleanly within milliseconds without killing the host thread!
- **Memory & table caps**: attach a `StoreLimits` / `ResourceLimiter` enforcing strict caps on linear memory bytes (for example `<= 32–64 MiB` per untrusted plugin instance), maximum `table` elements, maximum concurrent instances, and bounded `max_wasm_stack` depth so stack/heap exhaustion traps deterministically.
- Pool and reuse compiled `Component` artifacts across requests while instantiating a FRESH `Store` + `Instance` per untrusted invocation so zero mutable global state or linear memory leaks between tenants!
