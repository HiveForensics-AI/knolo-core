---
name: sha256-baseline-and-volatile-path-rules
description: Define AIDE attribute groups for binaries and configs while excluding high-churn runtime directories.
---
# SHA-256 Baseline Rules & Volatile Path Exclusions

## Operational Guidance
- Configure custom rule groups using p+i+n+u+g+s+m+c+acl+selinux+xattrs+sha256+sha512 on /bin, /sbin, /usr, and /etc while excluding /var/log, /proc, /sys, and /tmp.
- Test rule specificity with aide --config-check so negative exclusions (!/var/cache) never accidentally mask sensitive subdirectories.
