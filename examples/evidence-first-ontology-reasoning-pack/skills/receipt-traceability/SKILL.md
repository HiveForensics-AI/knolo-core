# Receipt traceability: cite the knowledge you used

An evidence-first conclusion has two halves: the reasoning chain inside the
domain, and proof of which knowledge produced it. Use this skill to attach
the second half. When knowledge is packed into a pinned, verifiable image
(such as a Knolo Knowledge Image) and queried through a receipt-writing
interface, every answer can carry a receipt that a third party can check
locally, offline, against the pin.

## What a receipt does and does not prove

- A receipt proves **integrity and replay**: this query, run against this
  exact pinned image (identified by byte digest and state root), returned
  these hits, and re-running the check reproduces that result. Tampering
  with the bundle or swapping the image breaks verification.
- A receipt does **not** prove the retrieved claim is true, the rule is
  correct, or the conclusion is right. `SATISFIED` in a receipt means
  evidence requirements were met when the record was written; it is not a
  verdict on the world. Never present a verified receipt as verified truth.
- The pin is the identity of the knowledge. Two agents citing the same
  `sha256` and `stateRoot` used the same knowledge, byte for byte. Two
  agents citing different pins may both be "right" relative to different
  knowledge versions — the disagreement is then about versions, and it is
  resolvable.

## Answer format

Structure consequential answers so each layer can be checked independently:

1. **Conclusion**, in one sentence, with its outcome class (`judged`,
   `withheld`, `judged-under-override`).
2. **Reasoning chain**: facts used (with sources), classification steps,
   derived parameters, rules fired, exclusions checked, missing facts if
   withheld.
3. **Knowledge citation**: pack identifier, image `sha256`, `stateRoot`, and
   the receipt reference (bundle digest or verified-answer object) for the
   query that retrieved the governing rules.
4. **Limits**: what was not checked, which facts remained `unknown`, and
   what would change the conclusion.

## Workflow

1. Mount the pinned image; verify the pin before querying, not after.
2. Query for the governing rules and record the receipt the interface
   writes. Do not fabricate a receipt for a query you did not run.
3. Export the receipt as a portable bundle; redact caller identity when the
   bundle will travel, remembering that the query text itself stays in the
   bundle — if the question is private, the receipt is private.
4. Verify the bundle against the pinned image locally
   (`knolo receipt verify`), then cite it (`knolo receipt cite`) to produce
   the pasteable verified-answer object.
5. Archive bundle, pin, and reasoning chain together. A conclusion whose
   receipt cannot be re-verified later is an anecdote with good formatting.

## Failure behaviour

- Pin mismatch, digest mismatch, or replay failure: stop and report. Do not
  fall back to unpinned knowledge and keep the citation.
- Missing receipt: the answer may still be given, labelled `uncited`, with
  the reason stated. Silence about a missing receipt is a false claim of
  traceability.
- Knowledge updated mid-investigation: finish the case on the pin it
  started with, then re-judge on the new pin and diff the chains. Version
  changes should produce visible diffs, not silent drift.
