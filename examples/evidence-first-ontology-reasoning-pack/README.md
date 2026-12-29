# Evidence-First Ontology Reasoning Pack

An original Apache-2.0 Knowledge Pack for agents that must reach determinate,
auditable conclusions from domain knowledge: safety inspections, eligibility
checks, compliance grading, and similar judgment tasks where "the model felt
confident" is not an acceptable reasoning chain.

Five focused skills cover the full loop:

- **Ontology reasoning** — model classes, relations, applicability
  conditions, classification and parameter derivation, and counting rules
  without double-counting. Extraction may be probabilistic; judgment is
  deterministic and replayable.
- **Evidence sufficiency gate** — unknown is not false. When required facts
  are missing, the agent withholds judgment and names the missing facts as
  targeted questions instead of forcing a verdict.
- **Induction promotion gate** — candidate concepts mined from cases,
  failures, and expert corrections are scored (support, counterexamples,
  restatement check), shadow-run, and promoted only through expert review.
  Reasoning uses knowledge; induction grows it.
- **Worked inspection cases** — four fully synthetic cases under a fictional
  rule set (ERS-1): judged major, withheld on generic wording, an exception
  boundary decided at the derivation layer, and a repeated unmapped concept
  entering the induction registry.
- **Receipt traceability** — cite the pinned knowledge behind a conclusion,
  verify and cite the query receipt locally, and never present a verified
  receipt as verified truth.

All content is original. The worked cases use invented premises and a
fictional rule set; this pack contains no real inspection data, no copied
regulatory text, and no proprietary rule library. It is a method pack, not a
safety code, and no conclusion in it should be applied to a real premises.

No secrets, private data, hosted vector database, model calls, or remote
query service are used. The build and receipt verification are local.

## Verified image pin

- `skills.v5` SHA-256: `4c77af7dfe1b4f42a8f42c73a8d4ab9111d87f31cbc9d638d88cc1a56d750ecc`
- `stateRoot`: `sha256-66bd43eca01891335fc61ad5e440b8a4961355f458a8961176150e45d36566b5`

The same pin is recorded in `verification/pins.json`; the packed bytes are
`verification/skills.v5`. After editing any skill, rebuild the image and
update these two values from `pins.json`; `verify.mjs` checks that README and
image pins agree.

## Rebuild and verify

From repository root, with Node.js 20+ and npm workspace dependencies
installed:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/evidence-first-ontology-reasoning-pack/build.mjs
node examples/evidence-first-ontology-reasoning-pack/verify.mjs
```

The build creates `verification/skills.v5`, pins, policy, and export report.
The verification script starts the real local `@knolo/mcp` stdio server with
the pinned image, runs `knolo_search` for "evidence sufficiency gate withhold
judgment", exports the server-written audit receipt with
`knolo receipt export --config`, verifies it with `knolo receipt verify`,
cites it with `knolo receipt cite`, and confirms that changing the bundle's
image digest is rejected as an integrity mismatch. Fresh receipt and report
files are written only under an OS temporary directory, so CI does not
rewrite the checkout. The fixed `verification/search.*` files are a sample
receipt and reports from one successful run. A receipt proves
integrity/replay against the pin, not the truth of any statement in the pack.

Direct verify/cite:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/evidence-first-ontology-reasoning-pack/verification/search.receipt.json \
  --pack examples/evidence-first-ontology-reasoning-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/evidence-first-ontology-reasoning-pack/verification/search.receipt.json \
  --pack examples/evidence-first-ontology-reasoning-pack/verification/skills.v5
```

## License and disclosure

Pack content is original and licensed Apache-2.0 (see `LICENSE` and
`NOTICE.md`). The build/verify scripts follow the pattern of the existing
example packs in this repository. Prepared with AI assistance; the human
contributor reviewed the content, confirmed the license and originality, and
approved publication under Apache-2.0 before submission.
