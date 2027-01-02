---
name: samba-windows-acls-and-vfs-modules
description: Preserve exact Windows NTFS ACL inheritance and macOS Finder compatibility in Samba using vfs_acl_xattr, vfs_fruit, and vfs_shadow_copy2.
---
# ACL Fidelity & Cross-Platform VFS Modules

## Share Configuration
- Enable `vfs objects = acl_xattr` with `map acl inherit = yes` and `acl_xattr:ignore system acls = yes` on dedicated Windows-managed shares so NTFS permission inheritance matches AD expectations without POSIX umask distortion.
- For mixed macOS + Windows creative shares, order VFS modules carefully (`vfs objects = fruit streams_xattr acl_xattr`) with `fruit:metadata = stream` and `fruit:nfs_aces = no` to prevent slow Finder listings and corrupt resource forks.
- Pair ZFS/Btrfs/LVM snapshots with `vfs_shadow_copy2` so Windows users can self-service restore Previous Versions without admin tickets.
