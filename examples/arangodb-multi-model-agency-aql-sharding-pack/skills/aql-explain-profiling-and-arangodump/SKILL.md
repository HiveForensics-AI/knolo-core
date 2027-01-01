---
name: aql-explain-profiling-and-arangodump
description: Eliminate full-collection scans and automate consistent cluster backups.
---
# AQL Query Profiling, Indexes & Hot/Logical Backups

## Operational Guidance
- Profile slow queries with db._profileQuery and db._explain, adding persistent/composite/TTL indexes before shipping new AQL traversals.
- Use arangodump with --compress-output and --threads (or enterprise hot backups) and test arangorestore into staging periodically.
