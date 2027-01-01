# Handoff: find the responder on call

The queue uses uppercase team codes and the rota uses lowercase codes.
Match the billing ticket to the billing responder regardless of case.
The shipping ticket has no matching responder. Returning the right task
with the wrong responder would still send the page to the wrong team.

```json
{
  "objects": [
    ["task", "invoice", {"team": "BILLING"}],
    ["task", "parcel", {"team": "SHIPPING"}],
    ["responder", "Sam", {"team": "billing"}],
    ["responder", "Lee", {"team": "returns"}]
  ],
  "query": "FROM task JOIN responder ON meta.team = meta.team",
  "expected": [["invoice", "Sam"]]
}
```
