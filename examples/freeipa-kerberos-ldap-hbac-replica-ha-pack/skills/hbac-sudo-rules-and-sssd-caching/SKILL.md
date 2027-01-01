---
name: hbac-sudo-rules-and-sssd-caching
description: Enforce least-privilege SSH host access and centralized sudoers via FreeIPA HBAC instead of static keys.
---
# HBAC Access Policies, Sudo Rules & SSSD Offline Cache

## Operational Guidance
- Disable the default allow_all HBAC rule only after creating and verifying explicit admin and service HBAC rules with ipa hbactest.
- Tune SSSD entry_cache_timeout and cache_credentials on enrolled Linux hosts so SSH logins survive transient network partitions to the IPA replicas.
