---
name: posix-xattr-and-filesystem-integrity
description: Validate POSIX extended-attribute limits and sidecar metadata directories on VersityGW filesystems.
---
# POSIX Filesystem Xattr Support & Metadata Consistency

## Operational Guidance
- Confirm the underlying POSIX filesystem (XFS, ext4, Lustre, GPFS) supports extended attributes or configure VersityGW --sidecar metadata storage explicitly when exporting NFS or xattr-limited mounts.
- Avoid out-of-band concurrent mutating scripts writing directly into VersityGW bucket directories while S3 clients upload multipart objects, or run periodic consistency checks for orphaned staging parts.
