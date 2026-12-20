# Recheck changed bounty terms

A saved listing is a dated observation, not permanent permission to submit. Immediately before a public submission, fetch the official listing again and record its URL, observation time, deadline and timezone, AI policy, entrant eligibility, acceptance criteria, advertised amount and currency, funding statement, and payout options. Keep a reference to the page or issue revision that supplied each fact. If the source cannot be reached, hold the submission and record the failed check.

## Material change gate

Compare the new observation to the one used when work began. A change to the deadline, AI policy, eligibility, acceptance criteria, reward, funding, or payout route is material. Put the work on hold, show the changed fields to the person entering, and decide whether the updated terms still permit the work. Never treat the old listing, a saved screenshot, or a verified Knolo query receipt as proof that the current sponsor terms are unchanged. A receipt only binds a query to a particular Knowledge Image.

The companion `compareOfferSnapshots` function in `triage.mjs` performs this mechanical comparison on two supplied JSON snapshots of the same URL. It requires increasing observation times and ignores payout-list order. It does not browse the listing or authenticate either snapshot. Re-run `triageOpportunity` on the newer observation after reviewing the changes; a previous `ready-to-attempt` result cannot authorize a later submission.

## Worked synthetic case

At 12:00Z, a fictional contest offers a $1,000 pool and permits AI-created work. At 13:00Z, its updated listing offers $750 and disallows AI-created work while changing the acceptance test. `compareOfferSnapshots` returns `hold-for-recheck` with `acceptanceCriteria`, `aiAllowed`, and `rewardMinor`. A new triage on the later terms returns `skip` because the AI policy now forbids this entry. The earlier receipt can still verify correctly; that fact does not override the newer rule. Record that no submission was made under the changed terms.
