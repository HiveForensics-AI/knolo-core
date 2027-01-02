# Peak pending stat calls exceed the metadata budget

One retention sweep asks for the metadata of every old receipt at once.
Many small files can produce a high peak even when the final result is a
single deletion. Count requests from dispatch to settlement. A peak of
24 pending calls means that 24 promises were outstanding together. It
does not tell you how many system calls ran simultaneously.

Choose a budget for this operation. Compare sequential, bounded and
unbounded runs on the same set of files. Keep total work, deletion order,
error handling and tie breaking fixed. Measure unrelated request latency
as well as the sweep itself. A bounded queue can reduce pressure while
taking longer to finish.

Try batches or a worker pool. A per-sweep limit is only a local bound if
sweeps can overlap. Wait for issued work to settle on failure. Test just
below, at and above the limit, then check that the same receipts remain
in all three cases. Changing a process-wide thread setting can obscure
the source of the burst.
