# NIST AI RMF 1.0 Risk Governance Pack

An original Apache-2.0 Knowledge Pack for engineering teams that adopt the NIST AI Risk Management Framework (AI RMF 1.0, NIST AI 100-1, January 2023). Four focused skills cover the four core functions GOVERN, MAP, MEASURE, and MANAGE, the nineteen categories inside them, and the seven trustworthiness characteristics a measured system is expected to demonstrate.

The pack is an engineering orientation, not a compliance certification, an audit opinion, or a substitute for the framework. It uses original paraphrase and links to the public NIST publications. Sources checked 2026-12-28 are the AI RMF on the NIST AI Resource Center (airc.nist.gov) and the AI RMF Playbook; the framework text prevails over this summary.

No secrets, private data, hosted vector database, model calls, or remote query service are used. The build and receipt verification are local.

## Verified image pin

- `skills.v5` SHA-256: `6d90657ff5c28fd59901af7939ea00a3f545c9c35f11e32163d30df7657a5942`
- `stateRoot`: `sha256-4e8d9b4492511481206919b9117a6a2b77a486341743ad77cb417d8aab3f334b`

The same pin is recorded in `verification/pins.json`; the packed bytes are `verification/skills.v5`. After editing any skill, rebuild the image and update these two values from `pins.json`; `verify.mjs` checks that README and image pins agree.

## Rebuild and verify

From repository root, with Node.js 20+ and npm workspace dependencies installed:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/nist-ai-rmf-pack/build.mjs
node examples/nist-ai-rmf-pack/verify.mjs
```

The build creates `verification/skills.v5`, pins, policy, and export report. The verification script starts the real local `@knolo/mcp` stdio server with the pinned image, runs `knolo_search`, exports the server-written audit receipt with `knolo receipt export --config`, verifies it with `knolo receipt verify`, cites it with `knolo receipt cite`, and confirms that changing the bundle's image digest is rejected as an integrity mismatch. It checks that the live receipt and verification report match the pinned image. No query is fabricated or sent to a hosted service. Fresh receipt and report files are written only under an OS temporary directory, so CI does not rewrite the checkout. The fixed `verification/search.*` files are a sample receipt and reports from one successful run; the verifier does not update them. A receipt proves integrity/replay against the pin, not the correctness of any framework statement.

Direct verify/cite:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/nist-ai-rmf-pack/verification/search.receipt.json \
  --pack examples/nist-ai-rmf-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/nist-ai-rmf-pack/verification/search.receipt.json \
  --pack examples/nist-ai-rmf-pack/verification/skills.v5
```

## Skills

- `govern-function` — the cross-cutting GOVERN function and its six categories: legal and regulatory requirements, roles and lines of communication, documented decisions with diverse perspectives, a critical-thinking safety-first culture, external complaints, and third-party AI risk.
- `map-function` — intended purpose, context, and settings; the task and its non-AI alternative; benefits and costs; component and legal-risk mapping including third-party data and software; and likelihood and magnitude of impacts.
- `measure-function` — metrics for mapped risks, TEVV test sets and tooling, tracking existing and emergent risks, deployment-context and user feedback, and the seven trustworthiness characteristics including harmful bias management.
- `manage-function` — the intended-purpose determination, resources and non-AI alternatives, third-party monitoring, post-deployment monitoring with incident response, risk treatment decisions, and decommissioning.

## Sources and license

Content is original paraphrase. Primary sources are the NIST AI RMF 1.0 (NIST AI 100-1) and the AI RMF Playbook on the [NIST AI Resource Center](https://airc.nist.gov/) ([Playbook PDF](https://airc.nist.gov/docs/AI_RMF_Playbook.pdf)), checked 2026-12-28. Source-specific citations are in each skill. The framework is a work of the United States government and is not restricted by copyright within the US; this pack paraphrases rather than reproduces it. Pack content is licensed Apache-2.0 as an original collection and does not relicense the linked materials.

## Contribution disclosure

Prepared with AI assistance. Before submission, the human contributor must review the content, confirm the license and source rights, and approve publication under Apache-2.0. The pack is an original paraphrase/checklist, not a copy of the NIST framework text; see `NOTICE.md` for source and endorsement boundaries.
