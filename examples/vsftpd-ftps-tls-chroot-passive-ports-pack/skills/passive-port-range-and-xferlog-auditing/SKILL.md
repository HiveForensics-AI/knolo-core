---
name: passive-port-range-and-xferlog-auditing
description: Configure NAT-safe passive mode ports and audit every uploaded or deleted file.
---
# Bounded Passive Port Ranges & Dual Transfer Logging

## Operational Guidance
- Pin pasv_min_port, pasv_max_port (e.g., 40000-40100), and pasv_address behind NAT firewalls, opening only TCP/21 plus that exact passive range.
- Enable dual_log_enable=YES and log_ftp_protocol=YES (or structured xferlog) forwarded to SIEM with fail2ban watching repeated 530 auth failures.
