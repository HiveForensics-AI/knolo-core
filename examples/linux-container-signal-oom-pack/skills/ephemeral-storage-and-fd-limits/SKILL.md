---
name: ephemeral-storage-and-fd-limits
description: Separate local storage eviction, inode exhaustion, open deleted logs and process descriptor exhaustion.
---

# Identify which file resource ran out

Start with the failed operation and its exact error. An application that cannot open a log may have free disk space. A Pod evicted for local storage may never see a failed write.

## Map the writes

Trace each high-volume path to its mount. An overlayfs container writable layer often holds temporary output and application logs. Modifying a lower-layer file can cause a copy-up into the writable layer. A tiny edit to a large file can therefore consume substantial space. Removing an image file can hide it with a whiteout while the lower layer remains on disk.

A disk-backed Kubernetes `emptyDir` survives individual container restarts within a Pod. It disappears with the Pod. Account for every container sharing the directory and set a suitable `sizeLimit`. A memory-backed `emptyDir` uses tmpfs and charges memory to the writing container. That choice can move an incident from storage eviction to OOM.

Where kubelet local storage accounting is supported, container logs and writable layers contribute to the container's ephemeral usage. Disk-backed `emptyDir` also contributes to Pod usage. Crossing a limit can lead to eviction after measurement. Node disk or inode pressure can trigger eviction below a Pod's own limit. Check the node filesystem layout and event reason before treating the limit as a synchronous write barrier.

Specify `ephemeral-storage` requests for scheduling and limits for isolation. Use explicit units such as `Mi` or `Gi`. Allow room for active output, rotated logs, temporary compression copies and overlapping uploads. Bound concurrency and retention. Rotating a runtime's stdout logs does not rotate the service's separate application log files.

## Distinguish EMFILE from ENFILE

The soft `RLIMIT_NOFILE` is one above the largest descriptor number the process may allocate. With ordinary contiguous allocation, the count approaches this threshold when `open` or `accept` starts returning EMFILE. Inspect `/proc/PID/limits` on the actual process. The interactive shell can have different limits.

Files, sockets, pipes and event descriptors all consume slots. A leak in a retry path can eventually prevent accepting connections or opening the very log that would record the problem. Close resources on success, cancellation and error. Cap connection pools and retry fan-out. Increasing the soft limit buys time only when a legitimate bounded workload needs more descriptors.

For ENFILE from `open`, investigate the host file table, including `/proc/sys/fs/file-nr` and `fs.file-max`. Duplicated descriptors can refer to the same open file description, so adding per-process descriptor counts does not yield the kernel's allocated file handle count.

## Explain a gap between df and du

An unlink removes a directory entry. With the last link gone, an open log still occupies space until the final reference is released. A writer can keep appending through its existing descriptor. A directory scan can miss those blocks, including kubelet scan-based accounting. Project quota monitoring, where configured, can track these blocks.

Arrange for a documented reopen after rename-based log rotation. Verify all writers and readers released the old inode, including log shippers. A coordinated restart can release stale handles if reopening is unavailable. Plan for the lost capacity during restart, preserve evidence and verify free space afterward.

See [local ephemeral storage](https://kubernetes.io/docs/concepts/storage/ephemeral-storage/), [overlayfs copy-up](https://docs.kernel.org/filesystems/overlayfs.html), [resource limits](https://man7.org/linux/man-pages/man2/getrlimit.2.html) and [open errors](https://man7.org/linux/man-pages/man2/open.2.html).

See the [incident runbook](knowledge/missing-space.md).

When using this guidance, cite the pinned state root and query receipt ID. A receipt is an integrity check. It does not mean a claim is proven. Include the observations that support the diagnosis.
