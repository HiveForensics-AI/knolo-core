# Would you ship the 83% version?

A support team rewrites one sentence in its CSV import guide. More people
start searching by error code. The fraction of requests that find the right
guide first climbs from 67% to 83%. **Both kinds of search got worse.**

| How people search |      Before |       After | After with the original traffic |
| ----------------- | ----------: | ----------: | ------------------------------: |
| Error code        | 19/20 (95%) | 72/80 (90%) |                     18/20 (90%) |
| Symptom           | 48/80 (60%) | 11/20 (55%) |                     44/80 (55%) |
| **All requests**  |  **67/100** |  **83/100** |                      **62/100** |

This is Simpson's paradox. The easier group grew from 20% to 80% of
requests. Keeping the same weight for each query exposes a five-point
drop. The counts in [cases.json](cases.json) are synthetic. The results
come from twelve actual `knolo_search` calls, six per image, with `limit: 1`.

## Run the comparison

From the repository root with Node 20 or later, install and build once.
The replay runs offline with a fresh temporary directory and in-memory MCP.

```sh
npm ci
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/search-traffic-mix/replay.mjs
```

The replay builds two [Box packs](../../docs/guides/pack-share-mount.md)
from the same three notes. Only a temporary copy of the
[delimiter guide](skills/delimiters/SKILL.md) changes.

```diff
-CSV042 reports a single column where the schema requires three fields.
+The importer reports one field where the schema requires three fields.
```

- `CSV042` loses its only hit. `single column` still returns one hit, but
  now a partial match points to [identifier types](skills/column-types/SKILL.md).
- `CSV017` and `leading zeros` still find the right note. `CSV063` and
  `mojibake` still miss. A miss and a wrong guide both score zero.

Keep the code and the phrase users type when editing the note. For your
own comparison, label the intended source for each query before searching.
Score the candidate twice, once with each set of counts. Inspect changes
in the top source even when the number of hits stays flat.

## Inspect the evidence

For `single column`, each [receipt bundle](../../docs/guides/receipt-bundle.md)
verifies the returned object and span against its own pack. Both pass.
Relevance comes from the independent source labels in `cases.json`.
Swap the packs and verification fails. The replay checks all three outcomes,
rebuilds both images byte for byte and checks the saved verify and cite output.

```sh
p=examples/search-traffic-mix/proof/after
node packages/cli/bin/knolo.mjs receipt verify "$p/search.receipt.json" --pack "$p/skills.v5"
node packages/cli/bin/knolo.mjs receipt cite "$p/search.receipt.json" --pack "$p/skills.v5"
```

Use `proof/before` for the original. The saved bundles were exported with
`@knolo/cli@6.2.11` and caller redaction. To keep a fresh pair, run
`node examples/search-traffic-mix/replay.mjs --save ./new-proof`.
The directory must be new. Receipt IDs and timestamps vary.

[Before · verify and cite](proof/before/results.json)

```text
sha256    620ac527b1c4ca20815d81d9ceae7d0570cfd0f144f8d7bcddae92d2a9e34ed7
stateRoot sha256-e88906e53cdadb0c4ad7dec95b2901f3a2b44e00427d146c326fd9abcdfa6419
```

[After · verify and cite](proof/after/results.json)

```text
sha256    56ba9adcb0f2f676fda23916dfeb3fc7d1f1c3031666632a6093e010343fb459
stateRoot sha256-aebde2ea36ced1f106e1663e2ab5a3013a0332585f325f89b7c01810b92ce870
```

The notes, error codes, cases and packs are original examples under
[Apache-2.0](../../LICENSE). No customer data is included.
