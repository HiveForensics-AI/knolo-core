# Unified GC Logging (`-Xlog:gc*`) and Time-to-Safepoint (TTSP)

Never tune GC flags blind: Java 17/21/25 Unified Logging (`-Xlog`) adds negligible overhead while exposing exact pause causes, allocation rates, and non-GC safepoint freezes.

## Recommended production logging flags

```text
-Xlog:gc*,gc+age=trace,safepoint:file=/var/log/jvm/gc.log:time,uptime,level,tags:filecount=5,filesize=50M
```

## Separating GC pauses from Safepoint TTSP and JIT stalls

- Inspect `safepoint` entries for **`Reaching safepoint`** (`TTSP`, Time-To-Safepoint): if an application spends `400ms` just *reaching* a safepoint while the actual GC work took `3ms`, the culprit is NOT GC — it is a tight uncounted loop, a huge `JNI` critical array copy, a page fault on memory-mapped files (`hsperfdata` on slow/full `/tmp`! Mount `/tmp` on tmpfs or check `PerfDisableSharedMem`), or container CPU throttling!
- Enable low-overhead **JDK Flight Recorder (`JFR`)** (`-XX:StartFlightRecording=disk=true,maxsize=250m,maxage=1h,settings=profile`) or `jcmd <pid> JFR.dump` to capture exact allocation stacks, lock contention, and GC phase breakdowns in production without attaching invasive agents.
