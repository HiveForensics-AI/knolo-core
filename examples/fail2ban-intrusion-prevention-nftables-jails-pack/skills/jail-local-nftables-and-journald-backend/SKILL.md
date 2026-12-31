---
name: jail-local-nftables-and-journald-backend
description: Configure Fail2ban via jail.local/jail.d with backend=systemd and nftables banaction for low-overhead blocking.
---
# jail.local Overrides, systemd-journald & nftables Set Blocking

## Operational Guidance
- Never edit /etc/fail2ban/jail.conf directly (package updates overwrite it); place all overrides in /etc/fail2ban/jail.local or /etc/fail2ban/jail.d/*.local and switch banaction to nftables-multiport/nftables-allports for O(1) set lookups.
- Use backend = systemd for sshd and systemd services so Fail2ban reads structured journald entries directly without logrotate race conditions or missing /var/log/auth.log files.
