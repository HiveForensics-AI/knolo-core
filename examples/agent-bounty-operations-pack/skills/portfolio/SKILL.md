# Portfolio reporting across bounty submissions

Give every opportunity a stable local ID. Keep its submission, reviewer decision, award, and receiving-account credit as separate evidence-backed events. At reporting time, show the state of each opportunity and totals by currency. Do not add USD awards to HKD receipts, infer an exchange rate from a transfer, or count a prize announcement as a bank credit. A contest's advertised pool belongs in the opportunity record, not the received-money total.

## Cross-record checks

Use the companion `reconcilePortfolio` function in `triage.mjs` to aggregate multiple single-opportunity ledgers. It rejects a repeated opportunity ID, one payment reference reused across two opportunities, and totals that exceed safe integer minor units. A public results page may legitimately support more than one award; its URL can appear in several records. Each underlying ledger still requires a submission before an award and an award before a payment. A rejected aggregation should be investigated at the source instead of silently dropping the duplicate row.

The function accepts supplied references as strings. It cannot inspect a PR, award notice, or bank statement to confirm that an event happened. Before reporting real income, verify the receiving account credit outside the tool and retain the evidence privately. Public summaries may show amounts and statuses but should omit bank identifiers, email addresses, and claim tokens.

## Worked synthetic report

One fictional contest is submitted and remains under review, while a separate fictional fixed award of USD 100 is marked paid with a hypothetical HKD 775 credit. The portfolio reports one `submitted` and one `paid` opportunity, `awardedByCurrency: { USD: 10000 }`, and `receivedByCurrency: { HKD: 77500 }`, with amounts in minor units. Those figures are demonstration inputs, not actual earnings. If the same credit reference is attached to both opportunities, aggregation fails rather than reporting the credit twice.
