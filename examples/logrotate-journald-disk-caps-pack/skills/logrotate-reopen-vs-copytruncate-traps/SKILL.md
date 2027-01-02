---
name: logrotate-reopen-vs-copytruncate-traps
description: Prevent lost log lines and deleted-open-file disk leaks in logrotate by using create + USR1 reopen signaling instead of copytruncate.
---
# logrotate Atomic Rotation & Open-FD Hygiene

## Rotation Safety
- Prefer `create 0640 app app` + `sharedscripts` + `postrotate` reopen signaling (e.g. `kill -USR1 $(cat /run/nginx.pid)`) over `copytruncate`; `copytruncate` suffers a race window that drops lines written between copy and truncate and breaks Fluent Bit/Filebeat inode tracking.
- Always include `missingok`, `notifempty`, `compress`, `delaycompress` (so processes still flushing the rotated file before reload do not write into a `.gz` stream), and `maxsize 200M`.
- Test every new `/etc/logrotate.d/*` rule with `logrotate -d /etc/logrotate.d/app` and check `su <user> <group>` permissions so non-root log directories never fail rotation silently.
