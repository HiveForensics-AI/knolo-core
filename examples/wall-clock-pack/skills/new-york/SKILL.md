---
name: new-york
description: Resolve missing and repeated minutes for New York in 2025.
---

# An hour missing in March and repeated in November

For a local appointment in `America/New_York`, confirm a replacement if
the caller asks for 02:30 on 9 March 2025. Normalizing it to 03:30 changes
the request. On 2 November, ask for the offset or the first or second
occurrence of any minute from 01:00 through 01:59. The first uses UTC−04:00
and the second UTC−05:00. Save the selected UTC instant with the zone.

| Local minute | UTC choices in chronological order |
| --- | --- |
| 2025-03-09T01:59 | 2025-03-09T06:59Z |
| 2025-03-09T02:00 | none |
| 2025-03-09T02:30 | none |
| 2025-03-09T02:59 | none |
| 2025-03-09T03:00 | 2025-03-09T07:00Z |
| 2025-11-02T00:59 | 2025-11-02T04:59Z |
| 2025-11-02T01:00 | 2025-11-02T05:00Z, 2025-11-02T06:00Z |
| 2025-11-02T01:30 | 2025-11-02T05:30Z, 2025-11-02T06:30Z |
| 2025-11-02T01:59 | 2025-11-02T05:59Z, 2025-11-02T06:59Z |
| 2025-11-02T02:00 | 2025-11-02T07:00Z |
