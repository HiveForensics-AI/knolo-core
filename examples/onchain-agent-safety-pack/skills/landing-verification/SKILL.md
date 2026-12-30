# Landing Verification

Use this skill after any signed action: a swap, deposit, bet, ticket,
post, claim, or transfer. Its core rule is simple: a wallet status of
"signed", "submitted", or "success" in an interface is a claim, not a
fact. The fact is the resulting state, read back from a source that
would change if the action had not happened.

## Signed is not landed

- Verify landing from state: balance delta, position or ticket list,
  activity feed, block explorer, or the counter the action was meant to
  move. Pick at least one source that cannot show the new state unless
  the transaction actually executed.
- Expect indexing lag. Dashboards, quest detectors, and activity feeds
  can trail the chain by minutes to hours, and credit can arrive in
  pieces: a base amount first, a multiplier recalculation later. Absence
  from a feed is not proof of failure, and presence in a wallet prompt
  is not proof of success.
- A prompt that expired, was rejected, or reported failure can still
  land late. Before retrying anything, rule out the late landing:
  re-read the balance and the relevant list. Retrying on top of a late
  landing is how one approved action becomes two spends.
- The mirror failure also happens: an interface shows a filled order or
  a registered ticket while no debit occurred. The balance is the
  arbiter. If nothing was deducted, nothing was bought, whatever the
  screen said.
- When a human reports "nothing appeared", "done", or "failed", check
  the outcome before triggering again. Repeated triggers against an
  unclear state create duplicate prompts, expired sessions, and
  eventually a double spend.

## Attribute credit honestly

- Itemise what each action earned from the activity feed, and compare
  the itemised sum with the total delta. When they differ, say so
  plainly: part of the delta is unattributed, possibly pending credit,
  a multiplier recalculation, or another action landing in the same
  window. Do not invent an attribution to make the numbers tie.
- Separate credit categories. Different dapps and action types usually
  have separate daily caps and separate credit lines; one category
  hitting its cap says nothing about another. Verify per category
  before declaring a whole system exhausted.
- Daily caps are often observable but not officially documented. Treat
  them as measurements, not rules: record the sequence that proved the
  cap (full credit, full credit, zero), note the date, and re-test
  cheaply after a reset instead of assuming permanence. A single zero
  can also be indexing lag; a zero that persists after recheck is a cap.
- Stop when credit per action collapses, even if a spending cap has
  not been reached. The budget is a ceiling, not a target, and actions
  earning zero are pure cost.
- Before declaring a day exhausted, inventory the non-obvious sources:
  one-shot missions, milestones, profile or post credit, referral
  credit, pending claims, and unclaimed prizes from earlier rounds.
  "Nothing left" is a claim that requires the inventory.

## Prices, amounts, and spend types

- Read prices from loaded live state, never from a placeholder shown
  while a page loads. Placeholder values in trading and game interfaces
  are routinely wrong by multiples, and a budget built on one is wrong
  in the same direction. If the price is not yet readable, the menu is
  not ready.
- Distinguish recoverable spend from sunk spend. A swap into a token
  still held, or a liquidity deposit, keeps value in the wallet; a bet,
  a ticket, or a dig is gone unless it wins. Report both against the
  cap separately, because they carry different risk at the same total.
- Track cumulative outflow against the approved cap after every action,
  including matching-token deposits that do not show in the native
  balance. Announce the running total at each signing prompt so the
  human approves with the full picture.
- Inflows during a session (faucet drips, prize claims) change the
  balance without changing the outflow. Reconcile explicitly: starting
  balance, plus inflows, minus outflow, equals ending balance. An
  unreconciled balance means an action landed or failed unnoticed.
- Claimable prizes are not claimed prizes. Report them as pending
  until the claim transaction lands and the balance moves; a claim flow
  can queue several settlement transactions, each needing its own
  signature.

## Records that make the next session safe

- Log per action: what was signed, exact amount, transaction hash or
  ticket/position identifier, observed credit, and running outflow.
  Log failures and expiries too; they are what prevents blind retries.
- Record baselines at session start (balance, points, rank) so deltas
  are measured, not remembered.
- Never record secrets, PINs, or one-time codes in the log. Identifiers
  needed for verification are public by design.
