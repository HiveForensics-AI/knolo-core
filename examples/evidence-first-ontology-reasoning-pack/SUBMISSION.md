# Knolo Open-Source Challenge submission

**Lane 3 — open-license Knowledge Pack with local receipt verify/cite
evidence. Refs #294.**

This pack adds five original skills for evidence-first agents that must reach
determinate, auditable conclusions from domain knowledge: ontology reasoning
(classification, parameter derivation, applicability, counting without
double-counting), an evidence sufficiency gate that withholds judgment on
insufficient information instead of forcing a verdict, an induction promotion
gate that grows the ontology through scored candidates, shadow running, and
expert promotion, four fully synthetic worked inspection cases under a
fictional rule set, and receipt traceability guidance for citing pinned
knowledge. It includes an Apache-2.0 license and notices, a clean V5 image
pin, reproducible local build and receipt evidence, and a tampered-receipt
rejection check.

Why this is useful to Knolo users: Knolo proves which knowledge an agent
used. This pack covers the complementary half — how an agent should reason
over that knowledge so conclusions are deterministic, gaps are explicit, and
the knowledge itself can grow without corrupting prior judgments. The
receipt-traceability skill ties the two halves together in one answer format.

## Reproduce from the repository root

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/evidence-first-ontology-reasoning-pack/build.mjs
node examples/evidence-first-ontology-reasoning-pack/verify.mjs
```

Expected verification result: `ok: true`, `verifyOk: true`, and
`tamperedRejected: true` with a digest-mismatch failure for the altered pack
hash. The script prints the image SHA-256 and stateRoot and checks the live
receipt against the pin, README, and `verification/pins.json`. It writes
per-run receipts/reports only to an OS temporary directory, leaving the
checkout clean.

## Scope and limitations

All cases and the ERS-1 rule set are fictional; the pack is a method
description, not a safety code or professional advice. A receipt proves
local integrity/replay against the pin, not the correctness of any claim in
the pack. Prepared with AI assistance; the human contributor reviewed the
content and approved Apache-2.0 publication.
