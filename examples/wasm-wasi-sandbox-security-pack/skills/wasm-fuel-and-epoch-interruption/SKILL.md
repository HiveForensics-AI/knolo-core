---
name: wasm-fuel-and-epoch-interruption
description: Bound untrusted WebAssembly execution time, stack depth, and linear memory growth.
---
# Wasm Fuel Metering, Epoch Interruption & Linear Memory Caps

## Deterministic Execution Budgets
- Enable both instruction fuel metering and wall-clock epoch interruption in Wasmtime/Wazero so infinite loops or pathological regexes trap cleanly without pinning host worker threads.
- Enforce `StoreLimits` (`memory_size`, `table_elements`, `instances`, `memories`) so a malicious `memory.grow` cannot trigger host OOM kills.
- Reuse compiled `Module` / `Component` artifacts across requests while creating a fresh `Store` and `Instance` per untrusted invocation to guarantee zero cross-tenant state leakage.
