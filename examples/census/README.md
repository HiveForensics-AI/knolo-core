# Why did the Connecticut county join lose every row?

A data analyst has a 2020 Census table and a 2024 ACS table, both
with five-character county GEOIDs. A direct inner join on that column
drops **every Connecticut row**. The 2020 table lists eight counties.
The 2024 table lists nine planning regions. Their identifier sets
are disjoint. Padding an ID back to five digits cannot fix that.

This small offline pack lets an agent explain the mismatch and find
the geography behind a code. Keep each identifier as text alongside
its vintage. If observations must be compared across years, first
obtain compatible boundaries or a suitable crosswalk for the measure.
This pack does not reallocate people, dollars or rates.

## Try the queries

- Ask `Why does a Connecticut county join lose every row?` for the
  reason and next steps.
- Search `ct09001` for Fairfield County in the 2020 snapshot.
- Search `ct09110` for Capitol Planning Region in the 2024 snapshot.
  These are two independent lookups, never a suggested mapping.

`prepare.mjs` writes 17 lookup notes and one explanation into a fresh
skills directory. `verify.mjs` checks the first search hit for every
code and the explanation, then returns the explanation's query receipt
ID. A receipt verifies the query against a pinned image. It cannot
establish that the source geography is correct.

## Check a file before joining

From the repository root, try the classifier with Node.js. Substitute your
own JSON array of `{ "year": 2020, "geoid": "09001" }` records for the sample.

```sh
node --input-type=module -e "import {classify} from './examples/census/verify.mjs'; import {readFileSync} from 'node:fs'; console.log(JSON.parse(readFileSync(process.argv[1], 'utf8')).map(classify))" examples/census/sample.json
```

[Sample input](sample.json) and [expected results](expected.json)
correspond row by row. For example, a 2024 row labelled `09001`
is flagged as a vintage mismatch. A numeric `9110` is rejected because
it has lost its leading zero. A correctly formatted but unlisted ID
is unknown. The check supports just these two snapshots. It tests
membership against [the local table](geography.json), independently
of ranked search, and checks every ID against the opposite snapshot.

## Reproduce the receipt

With Node.js 24 and the repository dependencies installed, run from the root:

```sh
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/census/demo.mjs
```

The demo builds the skills image with knolo-box, exports it, mounts it
read-only over MCP and checks 18 searches. It exports a redacted receipt
for the join question and runs `knolo receipt verify` and `knolo receipt cite`.
The last line identifies the temporary directory containing the image and
receipt. No model, API key or network connection is needed after installation.
See the [pack sharing guide](../../docs/guides/pack-share-mount.md).

[Recorded verification and citation](verification.json) were generated
with CLI 6.2.11. To use that version, pass the absolute path to its
`bin/knolo.mjs` as the first argument to the demo. The repository CLI
6.2.12 gave the same image pin. Receipt IDs and bundle hashes vary by run.

## Sources and reuse

U.S. Census Bureau, TIGERweb, Connecticut county-level geography.
Only the GEOID and NAME facts were transcribed. The table in this
directory records the source URL for each snapshot.

- [2020 Census, January 1, 2020](https://tigerweb.geo.census.gov/tigerwebmain/Files/acs24/tigerweb_acs24_county_2020_tab20_ct.html)
- [ACS24, January 1, 2024](https://tigerweb.geo.census.gov/tigerwebmain/Files/acs24/tigerweb_acs24_county_ct.html)
- [Final Changes to County Equivalents in Connecticut](https://www2.census.gov/geo/pdfs/reference/ct_county_equiv_change.pdf)

The source facts are public domain in the United States. The original
example code, explanations and generated notes are covered by the
repository's Apache-2.0 license. No Census Bureau endorsement is implied.
