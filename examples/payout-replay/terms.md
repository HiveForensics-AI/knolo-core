# Payout terms for the cedarshop exercise

The shop sells in US cents. The processor settles in Chinese fen. Quotes
are fen per US dollar. Each positive row is one sale at the payout quote.
Each negative row is one full refund at either its original sale quote or
the payout quote. A row supplies the original quote only for a refund.

Apply the quote before fees. Round either every signed row or the signed
batch sum to the nearest fen. Ties go away from zero. Charge a fixed fee
for each sale. Each full refund either returns that fee or leaves it paid.
One combination of these three choices applies to the entire history.

Schedule {"shop":"cedarshop","feeFen":7,"centsPerDollar":100}

Use archived payout totals only. Request the lowest total disclosure cost
that separates all surviving explanations with different predictions for
the pending batch. Break ties by fewer totals, then input order. If no
such set exists, report the remaining ambiguity. If no explanation fits,
report a conflict. Never use the pending amount to select an explanation.

# Payout terms for the birchshop exercise

The same three choices apply to this shop. Its flat fee differs.

Schedule {"shop":"birchshop","feeFen":9,"centsPerDollar":100}

Both shops, schedules and rates are fictional. The examples contain no
customer records. The source text is original and licensed under Apache-2.0.
