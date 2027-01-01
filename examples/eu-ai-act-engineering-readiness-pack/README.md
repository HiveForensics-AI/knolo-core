# EU AI Act Engineering Readiness Pack

An original Apache-2.0 Knowledge Pack for engineering/product teams preparing evidence and release controls for EU AI Act review. Four focused skills cover delivery readiness, role mapping, high-risk control evidence, and transparency/human-oversight engineering.

The pack is deliberately an orientation checklist, not a legal classification, compliance certification, or legal advice. It uses original paraphrase and links to public authoritative sources. Sources checked 2026-12-20 include the European Commission's policy page and the EUR-Lex consolidated text available 2026-07-27; future amendments or guidance may make this snapshot stale. Always validate the consolidated law, system facts, and deadlines with qualified counsel.

No secrets, private data, hosted vector database, model calls, or remote query service are used. The build and receipt verification are local.

## Verified image pin

- `skills.v5` SHA-256: `3a34ccf4cc28329f1db4a902ce94e688771facea2864751a4e07af963b5d15ba`
- `stateRoot`: `sha256-000dc20e88d1c5e731c31f49d43c0e64fade71d2e067dca513eba5d6440426d5`

The same pin is recorded in `verification/pins.json`; the packed bytes are `verification/skills.v5`. After editing any skill, rebuild the image and update these two values from `pins.json`; `verify.mjs` checks that README and image pins agree.

## Install from Hub

The published Hub pack is `hiveforensicsai/eu-ai-act-engineering-readiness@1.0.0`. The published sha256 is `3a34ccf4cc28329f1db4a902ce94e688771facea2864751a4e07af963b5d15ba`.

```bash
knolo add hiveforensicsai/eu-ai-act-engineering-readiness@1.0.0
```

## Rebuild and verify

From repository root, with Node.js 20+ and npm workspace dependencies installed:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/eu-ai-act-engineering-readiness-pack/build.mjs
node examples/eu-ai-act-engineering-readiness-pack/verify.mjs
```

The build creates `verification/skills.v5`, pins, policy, and export report. The verification script starts the real local `@knolo/mcp` stdio server with the pinned image, runs `knolo_search`, exports the server-written audit receipt with `knolo receipt export --config`, verifies it with `knolo receipt verify`, cites it with `knolo receipt cite`, and confirms that changing the bundle's image digest is rejected as an integrity mismatch. It checks that the live receipt and verification report match the pinned image. No query is fabricated or sent to a hosted service. Fresh receipt and report files are written only under an OS temporary directory, so CI does not rewrite the checkout. The fixed `verification/search.*` files are a sample receipt and reports from one successful run; the verifier does not update them. Repository CI runs the verifier in a separate step after the V5 release gate. A receipt proves integrity/replay against the pin, not the truth or legal correctness of any checklist statement.

Direct verify/cite:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/eu-ai-act-engineering-readiness-pack/verification/search.receipt.json \
  --pack examples/eu-ai-act-engineering-readiness-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/eu-ai-act-engineering-readiness-pack/verification/search.receipt.json \
  --pack examples/eu-ai-act-engineering-readiness-pack/verification/skills.v5
```

## Sources and license

Content is original paraphrase. Primary sources are Regulation (EU) 2024/1689 (current consolidated text, [EUR-Lex CELEX 02024R1689-20260727](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:02024R1689-20260727)), Regulation (EU) 2026/1744 ([Official Journal text](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=OJ:L_202601744)), and the European Commission's [AI Act policy page](https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai), checked 2026-12-20. Source-specific citations and scope caveats are in each skill. Legal texts remain subject to their own terms; this pack is licensed Apache-2.0 as an original collection and does not relicense the linked materials.

## Contribution disclosure

Prepared with AI assistance. Before submission, the human contributor must review the content, confirm the license and source rights, and approve publication under Apache-2.0. The pack is intended as an original paraphrase/checklist, not copied official legal text; see `NOTICE.md` for source and endorsement boundaries.
