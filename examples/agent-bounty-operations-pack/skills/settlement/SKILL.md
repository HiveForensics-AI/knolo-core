# Bounty settlement ledger

Track each opportunity through separate states: found, eligible, work started, submitted, accepted, awarded, payable, and paid. A task can return to blocked or rejected after submission. Only record income as paid when the receiving account or verifiable transaction shows the amount received.

## Ledger fields

Keep the submission URL and ID, reviewer decision, expected gross amount, currency, platform fees, payout method, expected settlement date, actual receipt date, actual amount, and evidence reference. Never put account numbers or wallet recovery material in a public ledger. Reconcile one award to one payout transaction to avoid counting a prize announcement and its later transfer twice.

The companion `reconcile` function in `triage.mjs` uses integer minor units. Record submission, award, and received payment as separate evidence-backed events. A payment can be recorded only after an award, and duplicate payment references or amounts above the award are rejected. For several opportunities, use the portfolio procedure to prevent the same payment credit from being counted in two jobs. The function cannot inspect a bank account or prove that an input event occurred; independent bank evidence is required before reporting real income.

## Reporting examples

- Submitted PR, awaiting review: earned and received both zero.
- Selected as a $100 winner, claim pending: awarded $100, received zero.
- $100 sent and $1 fee deducted, destination balance increased by $99: received $99; record the fee separately.

If a claim window exists, record its deadline and the official claim instructions immediately. Confirm the destination and network from the platform before sending a payout request. A card used to pay for services is not automatically an account that can receive freelance income.
