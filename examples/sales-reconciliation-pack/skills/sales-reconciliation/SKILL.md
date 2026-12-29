---
name: sales-reconciliation
description: Reconcile a sales CSV without silently changing source records.
---

# Sales reconciliation

Treat each input row as evidence. Preserve its original line number and
never overwrite the source. Require line_id, date, product and net_sales.
Check that dates are valid and amounts use one declared currency. Parse
amounts as decimal values or integer minor units, never binary floats.

Flag missing identifiers, duplicate line IDs and invalid amounts for review.
Keep an exclusion log with the source line and reason. Do not silently pick
one duplicate. Confirm whether negative amounts represent refunds before
including them in a net-sales total.

Reconcile input count to included plus excluded count. Reconcile included
amounts to both monthly and product totals. If the period, currency or
refund policy is unknown, label the result provisional and request clarification.


## Worked example

These fictional rows use INR. Confirm whether negative amounts are refunds
before including them. The example below assumes refunds are authorized.
Line numbers refer to data rows, starting at one.

```json
[
  {"line_id":"A","date":"2026-01-05","product":"Tea","net_sales":"100.00"},
  {"line_id":"B","date":"2026-01-08","product":"Coffee","net_sales":"50.00"},
  {"line_id":"C","date":"2026-02-02","product":"Tea","net_sales":"-10.00"},
  {"line_id":"D","date":"2026-02-03","product":"Tea","net_sales":"20.00"},
  {"line_id":"D","date":"2026-02-04","product":"Tea","net_sales":"25.00"},
  {"line_id":"E","date":"2026-02-30","product":"Tea","net_sales":"5.00"},
  {"line_id":"F","date":"2026-02-06","product":"","net_sales":"4.00"},
  {"line_id":"G","date":"2026-02-12","product":"Coffee","net_sales":"30.00"}
]
```

With refunds allowed, include rows 1, 2, 3 and 8. Exclude rows 4 and 5
because both repeat an ID, row 6 for an invalid date and row 7 for a missing
product. Eight input rows equal four included plus four excluded.

The total is INR 170.00. January is INR 150.00 and February INR 20.00.
Tea is INR 90.00 and Coffee INR 80.00. Both breakdowns sum to INR 170.00.
If refund treatment is unconfirmed, exclude row 3 too and label the
INR 180.00 positive-only subtotal provisional. Request the refund policy
before claiming net sales.
