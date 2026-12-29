---
name: recovery-window
description: Evaluate backup and restore-drill freshness against explicit limits.
---

# Recovery window

Compare the target backup's capture time with the evaluation time and an
explicit maximum acceptable data age. Separately compare the restore drill
completion time with an explicit maximum drill age. Reject timestamps in
the future instead of treating negative ages as fresh. A drill cannot
complete before the target backup was captured.

These are metadata checks, not a recovery-time objective measurement. A
real recovery plan must account for download, decryption, restoration,
application checks, and operational dependencies.
