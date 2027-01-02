# Cited case timeline examples

These examples run the local Knolo Case Timeline prototype on synthetic
statement PDFs. They make no network calls. A receipt proves integrity, not
truth. The export is designed to support evidence work. It is not a claim of
admissibility.

Build the packages first:

```bash
npm run build --workspace @knolo/case-timeline
```

## Programmatic pipeline

```bash
node examples/case-timeline/programmatic.mjs
```

This script ingests the Riverbend fixture, builds the timeline, exports it,
follows one citation, and verifies the export.

## Add a statement layout parser

```bash
node examples/case-timeline/custom-layout.mjs
```

This script registers a Harbor Savings Bank parser and runs it before the
built-in Riverbend and Northstar parsers.

## Plug in an OCR adapter stub

```bash
node examples/case-timeline/ocr-adapter.mjs
```

The stub fills a textless PDF page. No OCR engine is bundled.

## Smoke

```bash
node --test examples/case-timeline/smoke.mjs
```

The smoke runs the three scripts and checks their assertions. The same smoke
runs from `npm test` and from
`npm run test --workspace @knolo/case-timeline`.

## Recording demo

[`demo/`](demo/README.md) holds the VHS tape and helper scripts used for the
terminal walkthrough. The tape prints the rendered page as text. It does not
overlay an image on the terminal.
