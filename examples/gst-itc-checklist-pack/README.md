# GST ITC checklist pack

A redistributable Knowledge Pack for Challenge #294, Lane 3 (Knowledge
Packs & receipts). It packages an original monthly GST input tax credit
(ITC) reconciliation checklist and its decision rules into a V5
Knowledge Image that a second agent can mount read-only and cite.

All pack content is original text written for this example and licensed
Apache-2.0, the same license as this repository. The content is general
information about a reconciliation workflow, not tax advice. It
contains no credentials, no private memory, and no transcripts, and the
build does not use `--allow-private`.

## What is in the pack

- `sources/checklist.md` — the monthly reconciliation checklist:
  purchase register against GSTR-2B against GSTR-3B, eligibility
  screens, timing rules, and close-out.
- `sources/rules.md` — seven decision rules (claim gate, lower-of-two,
  blocked credit, 180-day reversal, imports, reverse charge, deadline
  sweep), each with the evidence to keep.

## Build and verify

Run from the repository root:

```bash
npm run build --workspace @knolo/core --workspace @knolo/tools
node examples/gst-itc-checklist-pack/run.mjs
```

`run.mjs` writes the two sources to a temporary directory, builds the
image with the core API (the `examples/glama` pattern — objects mirror
`knolo research package`, with a read-only `mcp:reader` policy committed
into the image so the MCP layer can search it), then checks the result:

1. `knolo verify` accepts the image, and the reported pin matches the
   file SHA-256.
2. `knolo research verify` accepts the pack, reports the packaging
   agent, and its `sha256` equals the SHA-256 of the image bytes.
3. A metadata search for `GSTR-2B` returns hits from the packed rules,
   so the mounted pack actually answers the question it was built for.
4. The pack is mounted read-only through the MCP service layer
   (`KnoloOpenClawService`, the layer behind `knolo_search`); the search
   emits a `qr_` query receipt, which `knolo receipt export` turns into
   a portable bundle that `knolo receipt verify` accepts and
   `knolo receipt cite` turns into a `knolo-verified-answer-v1` object
   pinned to the same `stateRoot`.

The script prints the pack `stateRoot` and `sha256` as JSON. Pin those
two values wherever the image is handed off: set `stateRoot` from
`knolo verify`, and set `sha256` to the SHA-256 of the file bytes
(`commitDigest` is not that pin). The same inputs write the same bytes,
so rebuilding from these sources reproduces the pin.

## Mount it

Point the read-only MCP server at the built image:

```bash
npx -y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json
```

with `mounts[].path` set to the `gst-itc.knolo` file and the
`stateRoot`/`sha256` pins from the build output. A host agent can then
search the checklist with `knolo_search` and cite answers with
`knolo receipt cite` against the exported bundle.

## Why this pack

ITC reconciliation is a monthly, rule-heavy workflow where the answer
must cite its evidence: which invoice matched, which rule excluded a
credit, which deadline applies. That is the shape a Knowledge Pack is
built for — the checklist travels as one pinned image, and every answer
can be checked against the receipt instead of trusted.
