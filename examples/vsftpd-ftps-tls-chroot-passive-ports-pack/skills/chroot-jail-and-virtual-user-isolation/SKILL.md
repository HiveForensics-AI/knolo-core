---
name: chroot-jail-and-virtual-user-isolation
description: Confine partner SFTP/FTPS accounts to upload directories without granting SSH shell access.
---
# Chroot Local Users & Non-Shell Virtual Account Isolation

## Operational Guidance
- Keep chroot_local_user=YES with a root-owned non-writable home directory and a writable upload/ subdirectory instead of setting allow_writeable_chroot=YES carelessly.
- Use PAM virtual users mapped via guest_enable=YES and user_config_dir per-partner configs with local_umask=027 and /usr/sbin/nologin shells.
