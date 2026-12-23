# Bounded Loops, Stack Ceiling, and Verifier Complexity

Even with modern Linux kernels (1M processed instructions per program), naive loops and deep inlining hit verifier state explosions fast.

## Choosing the right loop construct

- For small fixed upper bounds (for example <= 8 extension headers or fixed TLV iterations), use a simple loop with a compile-time constant bound (`for (int i = 0; i < MAX_STEPS; i++)`) and ensure the loop index is not modified through indirect memory.
- For larger iteration counts (tens to thousands of iterations on Linux 5.17+), prefer `bpf_loop(nr_loops, callback_fn, &ctx, 0)` or open-coded iterators (`bpf_for(i, 0, n)` on Linux 6.4+): the verifier validates the callback body once instead of unrolling every path.
- Keep early-exit conditions simple so the verifier's pruning engine can match equivalent register states across loop iterations.

## Managing the 512-byte stack and state explosion

- Every eBPF stack frame (combined across non-tail-called subprograms) is capped at 512 bytes; move large scratch structs, formatting buffers, or packet assembly workspaces into a `BPF_MAP_TYPE_PERCPU_ARRAY` with 1 entry (`key = 0`) instead of allocating them on the stack.
- Avoid `static __always_inline` on large branching helpers called from multiple sites; emit a real BPF-to-BPF global function (`__noinline`) on Linux 5.6+ so the verifier verifies the function body independently once.
