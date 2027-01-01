# Escalation: find the two longest waits

The desk has two open slots. Rank tasks by minutes waiting, longest first.
One migrated record has no timer. Missing values sort last even when the
direction is descending, so both measured waits should make the cut.

```json
{
  "objects": [
    ["task", "unknown", {}],
    ["task", "recent", {"minutes": 8}],
    ["task", "overdue", {"minutes": 51}]
  ],
  "query": "FROM task ORDER BY meta.minutes DESC LIMIT 2",
  "expected": [["overdue"], ["recent"]]
}
```
