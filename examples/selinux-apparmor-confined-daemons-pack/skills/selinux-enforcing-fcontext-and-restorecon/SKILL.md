---
name: selinux-enforcing-fcontext-and-restorecon
description: Fix SELinux permission denials properly without disabling Enforcing mode by registering persistent semanage fcontext/port rules and running restorecon.
---
# SELinux Persistent Labeling & Port Rules

## Enforcing-Mode Discipline
- Never run `setenforce 0` permanently or set `SELINUX=disabled` to work around a denial; diagnose exact AVC denials in `/var/log/audit/audit.log` using `ausearch -m avc -ts recent` and `sealert -a`.
- Always persist custom directory labels with `semanage fcontext -a -t httpd_sys_content_t '/srv/web(/.*)?'` followed by `restorecon -Rv /srv/web`—never rely on `chcon`, which is wiped on the next relabel in `selinux`.
- Register non-standard service ports cleanly with `semanage port -a -t http_port_t -p tcp 8081` rather than weakening daemon domain transitions.
