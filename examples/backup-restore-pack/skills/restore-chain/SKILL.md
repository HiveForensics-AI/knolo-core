---
name: restore-chain
description: Check the continuity of a full backup and its incremental backups.
---

# Restore chain

A restore chain starts with one full backup. Each incremental backup must
name the preceding backup as its parent. A missing, reordered, or unrelated
incremental makes the target chain incomplete. Keep the original chain and
investigate rather than assuming a later incremental contains the missing
data.

The manifest should identify every backup by an immutable ID and record its
SHA-256 digest. Comparing recorded digests is not the same as hashing the
backup bytes. Verify the bytes and storage access separately before a real
restore.
