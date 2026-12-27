# Return a reusable tail to inventory

Use the return rule when a reusable tail must go back into inventory. Both
trim allowances already include their end losses. A separate remnant takes
one more kerf after the last part. Four parts and a tail need four separations.
Measure the remaining length after all kerfs. At least 100.0 mm must remain
for a return. A smaller nonnegative tail is scrap and does not satisfy the
inventory request. A negative balance means the parts are short of stock.

Fictional sample shop, revision 1. Use decimal millimetres with at most one
fractional digit. Ask for the end condition if it is missing.

```json
{"mode":"return","cutsAfterLast":1,"minimumReturnMm":"100.0"}
```
