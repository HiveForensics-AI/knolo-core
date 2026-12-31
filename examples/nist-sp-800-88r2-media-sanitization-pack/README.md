# NIST SP 800-88r2 Media Sanitization Pack

An original Apache-2.0 Knowledge Pack for engineering teams that run media sanitization programs under NIST SP 800-88 Rev. 2 (Guidelines for Media Sanitization, September 2025). Three focused skills cover the clear/purge/destroy method selection, cryptographic erase and its key-management preconditions, and the verification and program practices that make sanitization auditable.

The pack is an engineering orientation, not a compliance certification, an audit opinion, or a substitute for the publication. It uses original paraphrase and links to the public NIST publication, which superseded Rev. 1 (December 2014) on 2025-09-26; sources were checked 2026-12-28 and the publication text prevails over this summary.

No secrets, private data, hosted vector database, model calls, or remote query service are used. The build and receipt verification are local.

## Verified image pin

- `skills.v5` SHA-256: `aedfb85cf67ee5a93f140e5c757e7801acb7008a10773c34c9d2c1886d56716d`
- `stateRoot`: `sha256-d32f0d8da3dfa51b68d07b85075036bf03b7ce252d05df6c13a401ea66021c8e`

The same pin is recorded in `verification/pins.json`; the packed bytes are `verification/skills.v5`. After editing any skill, rebuild the image and update these two values from `pins.json`; `verify.mjs` checks that README and image pins agree.

## Rebuild and verify

From repository root, with Node.js 20+ and npm workspace dependencies installed:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/nist-sp-800-88r2-media-sanitization-pack/build.mjs
node examples/nist-sp-800-88r2-media-sanitization-pack/verify.mjs
```

The build creates `verification/skills.v5`, pins, policy, and export report. The verification script starts the real local `@knolo/mcp` stdio server with the pinned image, runs `knolo_search`, exports the server-written audit receipt with `knolo receipt export --config`, verifies it with `knolo receipt verify`, cites it with `knolo receipt cite`, and confirms that changing the bundle's image digest is rejected as an integrity mismatch. It checks that the live receipt and verification report match the pinned image. No query is fabricated or sent to a hosted service. Fresh receipt and report files are written only under an OS temporary directory, so CI does not rewrite the checkout. The fixed `verification/search.*` files are a sample receipt and reports from one successful run; the verifier does not update them. A receipt proves integrity/replay against the pin, not the correctness of any guideline statement.

Direct verify/cite:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/nist-sp-800-88r2-media-sanitization-pack/verification/search.receipt.json \
  --pack examples/nist-sp-800-88r2-media-sanitization-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/nist-sp-800-88r2-media-sanitization-pack/verification/search.receipt.json \
  --pack examples/nist-sp-800-88r2-media-sanitization-pack/verification/skills.v5
```

## Skills

- `sanitization-methods` — the clear, purge, and destroy methods as Rev. 2 defines them, their applicability per medium, and the confidentiality-and-effort model for choosing one.
- `cryptographic-erase` — when destroying keys sanitizes media, the key-management conditions to check first, and the verification discipline it shares with purge.
- `verification-and-program` — sanitization verification versus validation, per-medium records, roles, and the program-level costs to budget for.

## Sources and license

Content is original paraphrase. The primary source is NIST SP 800-88 Rev. 2, Guidelines for Media Sanitization (September 2025), on [csrc.nist.gov/pubs/sp/800/88/r2/final](https://csrc.nist.gov/pubs/sp/800/88/r2/final), checked 2026-12-28; the publication PDF was parsed directly to verify the method definitions and section references. Source-specific citations are in each skill. The publication is a work of the United States government and is not restricted by copyright within the US; this pack paraphrases rather than reproduces it. Pack content is licensed Apache-2.0 as an original collection and does not relicense the linked materials.

## Contribution disclosure

Prepared with AI assistance. Before submission, the human contributor must review the content, confirm the license and source rights, and approve publication under Apache-2.0. The pack is an original paraphrase/checklist, not a copy of the NIST publication text; see `NOTICE.md` for source and endorsement boundaries.
