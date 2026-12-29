# Knolo + Memora: detect a stale document even when receipt verification passes

This independent synthetic example complements Knolo's native receipt integrity checks. It does not imply a Knolo bug or that Knolo has adopted Memora.

The two questions and approved revisions are fixed before execution. Three deliberately constructed packs preserve the same logical documents. No retrieval result is manually fabricated. Local Knolo MCP search and get return content, source identity and pack pins; the adapter maps exact synthetic content hashes to revision IDs and rejects unknown revisions or wrong image identity. It exports, verifies and cites every query receipt with Knolo's own CLI. Memora's existing Apache-2.0 ranked comparator evaluates the paired result sets.

| Scenario | Knolo receipt checks | Recall@1 | Paired check |
| --- | --- | --- | --- |
| Baseline | 2/2 valid | 1/2 | reference |
| Candidate: one stale refund, corrected invoice | 2/2 valid | 1/2 | BLOCK, one loss and one gain |
| Corrected candidate | 2/2 valid | 2/2 | PASS, zero losses |
| Wrong image for an existing receipt | rejected | n/a | not evaluated |

A valid receipt establishes integrity for the selected image and query, not whether an independently approved document revision was retrieved. A knowledge release gate can test both. The fixture intentionally rolls a policy back; it is not an observation about Knolo quality, an actual customer, or model accuracy. No hosted calls, automatic deployment, user records, telemetry or credentials.

Requirements: Node >=20, Python >=3.10 (without -O). Install pinned dependencies once (public packages, free, no lifecycle scripts), then run commands locally:

```sh
npm ci --ignore-scripts --no-audit --no-fund
python -m unittest -v
python demo.py evidence-new
```

Use a fresh output directory. Each run creates three isolated homes, removes them afterwards, and saves the images, public synthetic receipt bundles, pinned evidence and anonymous comparison corpora for review. The wrong-image verification must return nonzero. The complete script uses only stdlib Python and official local Knolo npm packages. Do not run it against a personal knowledge directory. Version labels are not inferred from filenames or ranking: the manifest binds known content hashes to approved revision IDs. For a real integration replace the fixture manifest with a trusted revision registry; schema validation, supported receipt verification, source permissions and evaluation policy are required. A strict regression gate is separate from authorization to deploy.

Source: Memora Checks main 975295dff365d1bc2186e7b3b1e7ef7528e760c3, examples/ranked/ranked_diff.py (Apache-2.0); copy includes trailing newline. Knolo versions from npm: CLI 6.2.13, Box 0.1.4, MCP 0.2.6, Core 6.2.7. Guide reference: upstream Knolo commit 386962ea771253944ed2f33ac99b098270770d76. Tested Node 24.24.0, Python 3.12.16.
