# Knolo Open-Source Challenge submission draft

## Lane and summary

**Lane 3 — open-license Knowledge Pack with local receipt verify/cite evidence.**

This pack offers four original engineering checklists for teams orienting themselves to EU AI Act delivery readiness, role mapping, high-risk-system control evidence, and transparency/human-oversight engineering. It includes an Apache-2.0 license and notices, a clean V5 image pin, reproducible local build and receipt evidence, and a receipt tamper-rejection check.

## Reproduce from the repository root

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/eu-ai-act-engineering-readiness-pack/build.mjs
node examples/eu-ai-act-engineering-readiness-pack/verify.mjs
```

The main CI job also runs `verify.mjs` after `npm run release:check`. Expected verification result: `ok: true`, `verifyOk: true`, and `tamperedRejected: true`; image SHA-256 and stateRoot are printed and checked against the README and `verification/pins.json`.

## Scope and limitations

The pack is an engineering orientation aid, not legal advice, a classification, or compliance certification. Legal deadlines and interpretations can change; users must check the current Official Journal and consult qualified counsel. A receipt proves local integrity/replay against the pin, not the correctness of the pack's legal or operational claims. Source and license details are in `README.md` and `NOTICE.md`.

## Draft pull request

**Title:** `[Challenge] Add EU AI Act engineering readiness Knowledge Pack (#294)`

**Body:**

> Adds an original Apache-2.0 Lane 3 Knowledge Pack with four engineering-readiness checklists, a clean V5 image pin, an actual local MCP search and receipt verify/cite evidence, and a tampered-receipt rejection check. The local build uses an isolated temporary publisher home; the verification runs the local `@knolo/mcp` server over stdio and does not query a hosted vector database or remote service.
>
> **Verify:** Run the commands above from the repository root. CI runs the receipt verification after the V5 release gate.
>
> This is an engineering orientation aid, not legal advice or a compliance certification. Please verify current legal text and dates in the Official Journal and seek qualified counsel. Receipt integrity does not establish the truth of legal or checklist claims.

## Standalone-pack comment alternative

If submitted as a standalone public pack instead of a repository PR, publish the pack to an accessible repository, then comment on challenge issue #294 with its URL, pin, and the actual output from `node examples/eu-ai-act-engineering-readiness-pack/verify.mjs`. Do not claim a public URL until one exists.
