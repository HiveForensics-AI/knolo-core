# Knolo Open-Source Challenge submission

**Lane 3 — open-license Knowledge Pack with local receipt verify/cite evidence.**

This pack adds eight original rules, plus a dated field audit, for judging
paid-task boards and bounty offers before an agent spends time on them. It ships
a pinned V5 Knowledge Image, an Apache-2.0 license, three exported receipts with
their verify and cite output, a rebuild script, and an offline verifier that also
runs a live MCP query and a tampered-receipt rejection check.

Standalone mirror with the same pin: <https://github.com/Saurabh6696426/knolo-bounty-triage>

## Reproduce from the repository root

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/cli
npm run build --workspace @knolo/mcp
node examples/bounty-triage/verify.mjs
```

Expected result: the committed receipts verify and cite against the pinned
image, the live MCP query produces a receipt with the same byteSha256 and
stateRoot, and the tampered bundle fails with `receipt bundle pack byte digest
mismatch` (exit code 1). The script prints a JSON summary with `ok: true` and
`tamperedRejected: true`.

## Scope and limitations

This pack is a triage helper, not a guarantee that any listing is or is not
paid. The field-audit counts are dated observations from 31 December 2026 and
will drift; recount before relying on them. A receipt proves integrity and
replay against the pin, not the truth of any claim.
