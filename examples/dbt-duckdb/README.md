# Which parcels changed price?

Two revisions of a freight tariff give the same total surcharge for six parcels: 1,350 cents. A check on the total would miss two changes.

Harbor now charges for parcels weighing exactly 10 kg. Mill drops the fee at that weight. The parcels one gram above and below the cutoff keep their old prices.

| Parcel | Weight (g) | Old (cents) | New (cents) | Change (cents) |
| --- | ---: | ---: | ---: | ---: |
| H-10 | 10000 | 0 | 450 | +450 |
| M-10 | 10000 | 450 | 0 | -450 |

## Run

The commands below use Node.js 26 and Python 3.13. Activate a fresh virtual environment and run them from the repository root:

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core --workspace @knolo/tools --workspace @knolo/box --workspace @knolo/mcp
python -m pip install dbt-core==1.12.0 dbt-duckdb==1.12.0 duckdb==1.5.6
node examples/dbt-duckdb/smoke.mjs freight-run
```

Choose a fresh output path each time. For the two images and the rate table alone, skip Python and add `--evidence-only` to the last command.

## Trace the 450 cents on H-10

Open `freight-run/workshop/changes.csv`. Match `new_receipt` on the H-10 row to `receipt.receiptId` in `freight-run/new/harbor.receipt.json`. Its query is `harbor`. Replay it with the image from that revision:

```sh
node packages/cli/bin/knolo.mjs receipt verify freight-run/new/harbor.receipt.json --pack freight-run/new/pack/files.v5
node packages/cli/bin/knolo.mjs receipt cite freight-run/new/harbor.receipt.json --pack freight-run/new/pack/files.v5
```

Each search writes a fresh receipt. Both [image pins](pins.json) stay fixed. The [sample receipt](proof/harbor.receipt.json) came from CLI 6.2.11. The smoke test compares its replay and citation with the saved [verify](proof/harbor.verify.json) and [cite](proof/harbor.cite.json) output.

## Where the checks happen

Knolo Box builds a local image for each revision of the [rate cards](rules). For each route, the MCP client expects one hit, then reads the matching object. The CLI replays the query against that image. Its receipt covers the lookup. The [parser](evidence.mjs) reads “at least” and “more than” as different comparisons.

dbt runs on DuckDB. It loads [six parcels](workshop/seeds/parcels.csv) and the generated `rate_cards.csv`. [parcel_fees](workshop/models/parcel_fees.sql) calculates both amounts. The [tests](workshop/tests) require one result per parcel and check amounts at 9999, 10000 and 10001 g. Only then does [changes](workshop/models/changes.sql) write the two rows above.

This example, including the fictional rate cards, uses [Apache-2.0](../../LICENSE).
