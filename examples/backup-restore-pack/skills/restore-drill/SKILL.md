---
name: restore-drill
description: Match an isolated restore drill to the backup and digest being evaluated.
---

# Restore drill

A successful backup job is not evidence that a restore will work. Restore
the intended chain into an isolated environment, verify application data
with checks appropriate to the system, and record the completion time.
Keep the drill record with the target backup ID and digest so evidence for
an older or different backup is not mistaken for evidence of this one.

A record of a successful drill is still a report, not independent proof.
The demonstration checker compares provided metadata; it does not open,
decrypt, restore, or inspect a backup.
