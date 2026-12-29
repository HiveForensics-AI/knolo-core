# Join fanout: why the invoice total doubled

Grain means what one row represents. For invoice A, lines L1 and L2 are 700 and 300 cents. Payments P1 and P2 are 600 and 400 cents. Both ledgers total 1000 cents. An inner join on invoice alone emits L1/P1, L1/P2, L2/P1 and L2/P2. Both sums become 2000. A zero difference between the two inflated sums is not a reconciliation.

Before merging, count each side by the full business key (tenant, currency, invoice). A matched key with m lines and n payments emits m times n pairs. Flag either count above one. Aggregate cents separately by key before joining summaries. Compare each side against its original control total, not just against the other side. Never use SUM(DISTINCT amount): two separate 500-cent lines are still 1000 cents.

Keep unmatched keys from both sides for review. Do not coerce missing identifiers to a shared placeholder. For a line-to-payment breakdown, require an allocation table with line ID, payment ID and allocated cents; do not invent the allocation from equal totals.
