# Missing disk space or descriptors

Record the affected mount path, PID, container ID, syscall and errno. Use the service's mount and PID namespaces with permission to inspect the process. In the following example, set `target` to the affected directory and `pid` to the service process number first.

```sh
df -h "$target"
df -i "$target"
grep 'Max open files' "/proc/$pid/limits"
ls -1 "/proc/$pid/fd" | wc -l
ls -l "/proc/$pid/fd" | grep ' (deleted)'
```

1. For ENOSPC, check free blocks and free inodes on that mount. Many tiny files can consume every inode while bytes remain. Compare a scoped `du -x` scan with filesystem usage during a quiet window. Account for other directories on the same filesystem.
2. If a deleted file remains open, match device and inode across the writer and log shipper. With sufficient access, `lsof +L1` can reveal other holders. Count a shared inode once. Check allocated blocks since sparse file length can overstate usage.
3. For EMFILE, sample descriptor counts before load, at peak and after idle. Group by sockets, pipes and regular files. A growing baseline across identical cycles suggests a leak. Inspect early returns and aborted requests. For ENFILE, compare node file table usage with the host ceiling.
4. For eviction, retain Pod events and node pressure conditions. Compare the writable layer, container logs and volume usage with their individual and combined budgets. A replacement Pod can erase the old evidence.

Test one full rotation under load. Require a new destination inode, release of the old references, stable descriptor baseline, bounded peak storage and continued successful writes.
