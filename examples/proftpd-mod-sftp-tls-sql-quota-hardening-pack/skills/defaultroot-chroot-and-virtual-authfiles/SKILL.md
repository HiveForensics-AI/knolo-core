---
name: defaultroot-chroot-and-virtual-authfiles
description: Confine partner accounts cleanly without creating real OS login users in /etc/passwd.
---
# DefaultRoot Chroot Jails & Isolated AuthUserFile

## Operational Guidance
- Set DefaultRoot ~, RequireValidShell off, and AuthOrder mod_auth_file.c pointing to a 0600 ftpasswd-generated AuthUserFile/AuthGroupFile.
- Disable ServerIdent (ServerIdent off) and cap MaxInstances, MaxClientsPerHost, and TimeoutStalled to resist connection exhaustion.
