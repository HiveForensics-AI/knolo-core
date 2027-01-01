---
name: winbind-idmap-and-windows-acls
description: Keep UID/GID mappings consistent across multiple Samba file servers joined to Active Directory.
---
# Deterministic Winbind IDMAP & vfs_acl_xattr

## Operational Guidance
- Configure idmap config DOMAIN : backend = rid (or ad with RFC2307) using identical non-overlapping ranges across all Samba member servers so file ownership matches everywhere.
- Enable vfs objects = acl_xattr with map acl inherit = yes and store dos attributes = yes so Windows NTFS permissions map cleanly onto Linux xattrs.
