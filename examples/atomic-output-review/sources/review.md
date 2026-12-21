# Node output publication review notes

Original field notes, Apache-2.0. Audience: contributors reviewing local
filesystem output in Node tools. These are review prompts, not a security
finding or a claim that every filesystem supports the same operations.

## No-replace publication

An existence check followed by rename does not reserve the destination.
A competing writer can create it between the check and publication. A useful
regression creates the competing file at that boundary and checks its bytes
after the attempted export. Each writer needs its own staging name.

A hard-link publication can provide a no-replace step when the filesystem
supports it and the staging file and destination are on the same filesystem.
Treat an existing destination as a conflict. Do not silently fall back to an
overwriting operation. Check filesystem errors on the supported platforms.
Atomic publication does not by itself promise durability across power loss.

## Staging ownership and cleanup

Track the staging path as owned until publication succeeds. A validation
callback can reject after bytes are written; rename can also fail because a
destination is a directory. Both paths need cleanup of the writer's temporary
file. Release staging ownership after successful rename. Best-effort cleanup
must preserve the original failure, and must not delete another writer's
committed file or directory. Recursive rollback of a shared output directory
can remove someone else's output; removing only an empty directory is narrower.

For each failure injection, inspect the directory, compare existing receipt
bytes and then perform a fresh operation. A handled rejection should not poison
the queue for subsequent writes. Keeping a receipt count alone misses orphan
staging files that retention deliberately ignores.

## Streaming output failures

A writable file stream can fail while the HTTP body is stalled. Waiting for
the download loop to finish before observing output errors can miss the error
or leave the operation hanging. Use a pipeline that observes both sides and
propagates cancellation. A regression should stall the source, inject a real
output error, assert prompt rejection and check temporary-file cleanup.

Separate success, conflict, validation rejection and output I/O failure. The
useful result is the observed bytes and recovery behavior, not just an exit code.

## Concrete evidence and limits

Knolo PR475 adds concurrent receipt-export conflict tests; PR478 covers output
stream errors; PR487 covers query and evidence staging cleanup. These PRs were
open when these notes were written on 2026-12-12. Their regression tests and
public CI are linked in the example README. No universal crash-safety proof is
claimed. A Knolo receipt proves that a query result matches this pinned text;
it does not establish that the engineering advice is true.
