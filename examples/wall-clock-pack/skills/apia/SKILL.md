---
name: apia
description: Check a historical appointment against Samoa's skipped calendar date.
---

# A date with no local minutes in Apia

When importing a local appointment in `Pacific/Apia`, flag 30 December
2011 for review. Samoa moved from UTC−10:00 to UTC+14:00 at that boundary.
The last minute of the 29th and the first minute of the 31st are consecutive
in UTC. Keep the original label in the import log and ask the sender for
a corrected date. A missing date cannot be fixed by selecting another hour.

| Local minute | UTC choices in chronological order |
| --- | --- |
| 2011-12-29T23:59 | 2011-12-30T09:59Z |
| 2011-12-30T00:00 | none |
| 2011-12-30T12:00 | none |
| 2011-12-30T23:59 | none |
| 2011-12-31T00:00 | 2011-12-30T10:00Z |
