# Intake: pick the first unassigned task

An explicit null owner marks an available task. If the import omitted
the field, the owner is unknown. Only available tasks at numeric stage 1
are ready. Smaller priority numbers go first.

A has no owner field. B has a boolean stage. If either slips through
the filters, the one-task limit hides C, the only eligible task.

```json
{
  "objects": [
    ["task", "A", {"stage": 1, "priority": 1}],
    ["task", "B", {"owner": null, "stage": true, "priority": 2}],
    ["task", "C", {"owner": null, "stage": 1, "priority": 3}]
  ],
  "query": "FROM task WHERE meta.owner = null AND meta.stage = 1 ORDER BY meta.priority LIMIT 1",
  "expected": [["C"]]
}
```
