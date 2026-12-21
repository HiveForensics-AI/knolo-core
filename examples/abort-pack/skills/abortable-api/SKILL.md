---
name: abortable-api
description: Design an abort-aware promise API and clean up cancellation listeners.
---
# Build an abort-aware API
Accept an AbortSignal as an optional input. Before starting work, check whether it is already aborted and reject with its reason; throwIfAborted can perform that check. Register an abort listener before starting cancellable work, and on abort stop the underlying work where possible and reject unsettled promises with the signal reason. A signal cannot automatically cancel an API that ignores it.

Remove the listener when the operation completes or fails. A once listener removes itself on abort, but does not remove itself when normal completion occurs first. Guard settlement and cleanup so cancellation and completion racing do not leave resources or listeners behind. If cancellation cannot interrupt an underlying task, document that limitation and ignore late results rather than claiming the task stopped.

## Checks
Test a pre-aborted signal, abort during work, success and failure without abort, and a completion-abort race. Verify cleanup, reason propagation, and no effect from an abort after settlement. These are suggested checks, not results from a browser run.

Source: https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal
Source: https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/throwIfAborted
