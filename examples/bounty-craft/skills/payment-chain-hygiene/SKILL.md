# Payment Chain and Patch Hygiene

## Payment chain

The path from merged PR to settled funds is: merge -> claim -> withdraw -> on-chain. Every link adds latency, and claim plus withdraw require the account holder. Automate everything up to that click, then hand the holder a one-screen instruction sheet (which page, which button, which invoice).

## Lightning withdrawal notes

- Create the withdrawal invoice at withdraw time, not earlier: short-lived invoices (~72 h) expire if generated before the balance exists.
- Keep roughly 2% of the amount in the bounty platform for lightning network fees.
- Any lightning invoice works as a withdrawal destination; the holder's own wallet app can generate one.

## Patch hygiene

- Normalize patch files to LF before pushing. Windows CRLF corrupts anchors, doubles lines, and produces dirty diffs that reviewers reject.
- One concern per PR; reference the bounty issue number in the PR body.
- Attach verification output (build logs, receipt verify and cite output) to the submission so reviewers can reproduce without asking.

## Provenance

Ship submissions with a knolo receipt (verify + cite) when the work references a Knowledge Image: a receipt is an integrity check, not a proof of claims, but it lets reviewers replay exactly what was used.
