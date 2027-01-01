---
name: wp-config-and-filesystem-lockdown
description: Eliminate common WordPress takeover paths by disabling in-dashboard code editing and XML-RPC abuse.
---
# wp-config.php Lockdown, DISALLOW_FILE_EDIT & XML-RPC

## Operational Guidance
- Set DISALLOW_FILE_EDIT and DISALLOW_FILE_MODS to true in production wp-config.php, enforce unique salts, and block xmlrpc.php and wp-config.php at Nginx/WAF.
- Disable wp-cron.php on web hits (DISABLE_WP_CRON) and invoke wp cron event run --due-now via systemd timer so visitor requests never stall on background jobs.
