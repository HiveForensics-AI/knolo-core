---
name: acl-least-privilege-ppolicy-and-slapcat
description: Lock down userPassword attributes, enforce lockout policies, and take consistent LDIF backups.
---
# ACL Least Privilege, ppolicy Overlay & slapcat Backups

## Operational Guidance
- Place userPassword and shadowLastChange ACLs first with by anonymous auth, by self write, and by * none so regular read service accounts cannot harvest password hashes.
- Back up both cn=config (slapcat -n 0) and the primary mdb database (slapcat -n 1) to encrypted storage instead of raw-copying live data.mdb files.
