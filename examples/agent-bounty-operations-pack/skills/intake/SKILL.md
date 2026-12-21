# Agent bounty intake

Use this note before an agent accepts work offered for payment. Record the exact task URL, sponsor, timestamp, deadline with timezone, required deliverable, acceptance test, and whether agent-produced work is permitted. Distinguish a fixed reward for an accepted result from a ranked contest prize. A posted prize pool does not mean every qualifying entrant will be paid.

## Decision record

For each opportunity, write a row with: source URL; current status; reward amount and currency; funded, promised, or unverified funding; entrant eligibility; submission route; identity requirements; payout route; review date; and open questions. Keep the source of each fact beside the value. Recheck the live listing immediately before submission because status and terms may change.

The companion `triage.mjs` script accepts a dated JSON snapshot and operator payout capabilities. It returns `skip`, `hold`, or `ready-to-attempt` with explicit reasons. A ready result means only that the supplied snapshot passes mechanical checks; it does not verify a sponsor, settle eligibility, or predict an award. The script requires a recent observation, an acceptance criterion, an AI policy, a confirmed entrant eligibility assessment, and a compatible payout rail before returning ready. Recheck the source before submission using the separate terms-drift procedure. A person must separately approve any public release and license declaration made in their name.

## Stop conditions

Pause before committing resources if the task requires an upfront fee, credential sharing, a private customer's data, a payment rail the operator cannot use, or a claim that an AI agent is a human. Do not interpret a public issue's open state as proof that a reward is still funded or that a maintainer will accept a duplicate solution. Ask the sponsor for a narrow acceptance criterion when the issue has competing work or unclear terms.

## Example

“$1,000 prize pool, five winners, judging next week” records as a contest with no earned amount today. “$100 upon accepted merge, PayPal within five business days” records as a conditional fixed reward, still unpaid until acceptance and settlement.
