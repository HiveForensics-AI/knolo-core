---
name: selinux-booleans-and-minimal-audit2allow
description: Keep custom SELinux policies tight by checking built-in booleans first, confining tests with permissive domains, and auditing generated TE rules.
---
# Booleans & Minimal Custom Policy Modules

## Least-Privilege Policy Rules
- Check existing targeted booleans (`getsebool -a | grep httpd`) before writing custom `.te` modules—e.g. `setsebool -P httpd_can_network_connect on` solves reverse-proxy denials cleanly without custom policy maintenance.
- When developing a new policy for a custom service, set only that single domain permissive (`semanage permissive -a myapp_t`) instead of dropping the whole host out of Enforcing mode.
- Never pipe `audit2allow -M` straight into `semodule -i` blindly; inspect the generated `.te` file to ensure you are not granting overly broad `unconfined_t` or `shadow_t` read access.
