---
name: mod-ban-and-extended-xferlog-auditing
description: Auto-ban credential stuffing IPs and record every SFTP/FTPS transfer cleanly.
---
# mod_ban Brute-Force Mitigation & ExtendedLog Auditing

## Operational Guidance
- Enable mod_ban with BanOnEvent MaxLoginAttempts 5/00:05:00 01:00:00 and BanControlsACLs so brute-force probes are blocked in-process.
- Validate config edits with proftpd -t before reload and write ExtendedLog entries for READ/WRITE/AUTH classes to SIEM.
