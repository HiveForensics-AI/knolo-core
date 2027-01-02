# `@knolo/case-timeline`

Working name: Knolo Case Timeline.

This prototype is a local tool for investigators and lawyers who receive a
stack of bank-statement PDFs. It extracts transactions into one timeline.
Each entry cites the source file digest, page, line, and character offsets.
A third party can verify the export offline.

**Integrity, not truth.** A Knolo receipt proves that the bytes and the plan
match. It does not prove that a statement line is true, that a payment was
authorized, or that a legal claim is established. The tool is designed to
support evidence work.

```bash
npm run build --workspace @knolo/case-timeline
node packages/case-timeline/bin/knolo-case-timeline.mjs demo --out ./case-timeline-demo
node packages/case-timeline/bin/knolo-case-timeline.mjs verify --export ./case-timeline-demo
```

The pipeline:

1. `@knolo/ingest-pdf` reads text-layer PDFs and emits locators
2. Two synthetic layouts are parsed into transaction records
3. Records are packed as V5 `chunk` objects (`kind` stays within the V5 set)
4. EQL `ORDER BY meta.timelinekey` builds a deterministic timeline
5. `@knolo/evidence-gate` requires each transaction to cite its page span
6. Generic gap flags cover missing declared pages, balance discontinuities,
   missing evidence, and pages that still need OCR
7. The export includes the image, cited timeline, query receipt, evidence
   certificate, and a manifest root

No cloud calls. No paid or case-specific pattern scoring.

## Limits

- Prototype layouts: Riverbend Community Bank and Northstar Credit Union
- Text-layer PDFs; OCR only through an optional ingest adapter
- Gap checks are generic arithmetic and page-label checks
- Verification checks integrity of the export, image, query, citations, and
  evidence certificate
