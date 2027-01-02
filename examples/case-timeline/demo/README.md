# Case timeline recording demo

This directory holds the terminal walkthrough for the prototype. It is a
documented example, not a published CLI. The tape lists the synthetic
fixtures, renders one PDF page with `pdftoppm`, prints that page as text,
runs the pipeline, follows one citation, shows gap flags, verifies the
export, tampers one amount, and ends on the integrity-not-truth line.

The recording does not overlay the PNG on the terminal. After `pdftoppm`,
the tape prints the page with `pdftotext` so the statement stays readable.

## Requirements

- A built `@knolo/case-timeline` workspace
- [VHS](https://github.com/charmbracelet/vhs) and `ttyd` on `PATH`
- `pdftoppm` and `pdftotext` from poppler-utils

## Record

From the repository root:

```bash
npm run build --workspace @knolo/case-timeline
vhs examples/case-timeline/demo/demo.tape
```

The tape writes `case-timeline-demo.mp4` in the current directory. Helper
scripts live beside the tape and are only used by the recording.
