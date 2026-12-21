---
name: signal-composition
description: Combine user cancellation and deadlines with AbortSignal while preserving failure reasons.
---
# Compose cancellation signals
AbortSignal.any accepts signals and produces a signal that aborts when the first input aborts. Its reason is the winning signal reason. An already-aborted input can make the combined signal aborted immediately. Pass the combined signal to an operation that actually supports it; a signal alone cannot stop arbitrary work.

AbortSignal.timeout creates a signal whose reason is a TimeoutError DOMException when its deadline expires. Its timeout measures active time, which may pause while a document or worker is suspended. Combining it with a user-controlled signal allows either event to cancel supported work. Feature-detect any and timeout and test target runtimes before depending on them; provide an explicit fallback where required.

Keep cancellation, timeout, and unrelated failures distinguishable. A caller can inspect the combined reason, but should not infer that all failures after a deadline were caused by it. Never reuse an aborted controller for a retry.

## Checks
Test a pre-aborted input, user cancellation before timeout, timeout before user cancellation, and normal completion. Assert the winning reason and that downstream work observes the signal. These are suggested tests, not claims about a particular browser run.

Sources: https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/any_static
https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static
