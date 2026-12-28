# NIST SP 800-63-4 Identity Assurance Pack

An original Apache-2.0 Knowledge Pack for engineering teams that have to pick, implement, and document digital identity assurance levels under NIST SP 800-63-4. Four focused skills cover identity proofing (IAL), authentication (AAL), federation (FAL), and the restricted authenticators that teams must migrate off.

The pack is an engineering orientation, not a compliance certification, an audit opinion, or a substitute for the guideline. It uses original paraphrase and links to the public NIST publications. Sources checked 2026-12-28 are the final SP 800-63-4 (July 2025) and its volumes SP 800-63A-4, SP 800-63B-4, and SP 800-63C-4 on pages.nist.gov; the guideline text prevails over this summary.

No secrets, private data, hosted vector database, model calls, or remote query service are used. The build and receipt verification are local.

## Verified image pin

- `skills.v5` SHA-256: `c9e126fba3906a35f4f27ce5ebd0a376ab7c63ef90d52728541be007e1b0e502`
- `stateRoot`: `sha256-f257f092ade95456efeafb30cead8ecc6926cf03e755cf1ba558aa47d508fac3`

The same pin is recorded in `verification/pins.json`; the packed bytes are `verification/skills.v5`. After editing any skill, rebuild the image and update these two values from `pins.json`; `verify.mjs` checks that README and image pins agree.

## Rebuild and verify

From repository root, with Node.js 20+ and npm workspace dependencies installed:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/nist-sp-800-63-4-identity-pack/build.mjs
node examples/nist-sp-800-63-4-identity-pack/verify.mjs
```

The build creates `verification/skills.v5`, pins, policy, and export report. The verification script starts the real local `@knolo/mcp` stdio server with the pinned image, runs `knolo_search`, exports the server-written audit receipt with `knolo receipt export --config`, verifies it with `knolo receipt verify`, cites it with `knolo receipt cite`, and confirms that changing the bundle's image digest is rejected as an integrity mismatch. It checks that the live receipt and verification report match the pinned image. No query is fabricated or sent to a hosted service. Fresh receipt and report files are written only under an OS temporary directory, so CI does not rewrite the checkout. The fixed `verification/search.*` files are a sample receipt and reports from one successful run; the verifier does not update them. A receipt proves integrity/replay against the pin, not the correctness of any guideline statement.

Direct verify/cite:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/nist-sp-800-63-4-identity-pack/verification/search.receipt.json \
  --pack examples/nist-sp-800-63-4-identity-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/nist-sp-800-63-4-identity-pack/verification/search.receipt.json \
  --pack examples/nist-sp-800-63-4-identity-pack/verification/skills.v5
```

## Skills

- `identity-assurance-levels` — what IAL1, IAL2, and IAL3 assert, FAIR/STRONG/SUPERIOR evidence, core attributes, and the numeric proofing thresholds.
- `authenticator-assurance-levels` — AAL1/2/3, factor combinations, phishing resistance and the methods that earn the name, reauthentication timeouts, synced passkeys at AAL3.
- `federation-assurance-levels` — FAL1/2/3, signed and audience-restricted assertions, RP-initiated transactions, holder-of-key at FAL3, xAL signaling defaults, and subscriber wallets.
- `restricted-authenticators-and-migration` — PSTN restriction, the email ban, KBV exclusion, and a migration checklist with the guideline's numeric limits.

## Sources and license

Content is original paraphrase. Primary sources are NIST SP 800-63-4 and its volumes, all on [pages.nist.gov/800-63-4](https://pages.nist.gov/800-63-4/) ([63A](https://pages.nist.gov/800-63-4/sp800-63a.html), [63B](https://pages.nist.gov/800-63-4/sp800-63b.html), [63C](https://pages.nist.gov/800-63-4/sp800-63c.html)), checked 2026-12-28. Source-specific citations are in each skill. The guideline text is a work of the United States government and is not restricted by copyright within the US; this pack paraphrases rather than reproduces it. Pack content is licensed Apache-2.0 as an original collection and does not relicense the linked materials.

## Contribution disclosure

Prepared with AI assistance. Before submission, the human contributor must review the content, confirm the license and source rights, and approve publication under Apache-2.0. The pack is an original paraphrase/checklist, not a copy of the NIST guideline text; see `NOTICE.md` for source and endorsement boundaries.
