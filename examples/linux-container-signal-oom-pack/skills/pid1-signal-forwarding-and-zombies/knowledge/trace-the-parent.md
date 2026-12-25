# Stop timeout or zombie backlog

Use a disposable replica with the deployed entrypoint and normal worker count. Capture the process tree twice, first at idle and again after a burst of short jobs. In an image with procps, run

```sh
ps -eo pid,ppid,pgid,sid,stat,comm
grep -E '^(Name|Pid|PPid|SigBlk|SigIgn|SigCgt):' /proc/1/status
```

1. Match the configured executable to a PID. If a wrapper owns PID 1, identify its child and process group. Signal masks are clues only. Default PID 1 protection need not appear as an explicit ignore bit.
2. Request a normal container stop from the test harness. Correlate the runtime stop time with handler entry, worker exits and parent exit. Missing handler entry suggests a wrong signal, blocked signal, missing handler or forwarding gap. Handler entry followed by a timeout points to a stuck drain or child wait.
3. For persistent `Z` states, group by PPID. A growing backlog under the worker manager calls for a fix in that manager. Zombies reparented to init call for a reaper there. One transient sample during worker turnover is insufficient.
4. Repeat with the proposed change. Require handler entry on the real stop path, observed exits for the outstanding jobs and a return to the baseline zombie count after every burst. Save the parent and worker exit sequence with the test result.
