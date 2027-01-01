---
name: notedb-and-git-gc-maintenance
description: Keep Gerrit NoteDb repositories fast with bitmaps, aggressive repacking, and packfile discipline.
---
# NoteDb Storage Hygiene & Scheduled Git Repacking

## Operational Guidance
- Schedule periodic gerrit gc (with --preserve-oldpacks and pack.writeBitmaps=true) on All-Users, All-Projects, and active monorepos to prevent loose-object slowdown.
- Back up All-Projects, All-Users, and the review site etc/ directory together so NoteDb metadata and group ACLs stay consistent.
