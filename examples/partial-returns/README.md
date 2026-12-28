# Quoting a partial return with torn labels

A classroom paid 2,900 cents for three sketch kits after one coupon.
The till assigned the discount at checkout. The original net prices are
967 cents for A1, 966 for A2 and 967 for B1. Two kits come back marked
`A?` and `?1`. Is it safe to quote 1,934 cents?

**Ask for the digit on the first kit.** If it is 1, the second kit has
to be B1, so quote 1,934. If it is 2, either remaining kit gives 1,933.
Asking for the letter on the second kit could leave the question open.

| Labels | Prior returns | Possible cents | Counter action |
| --- | --- | --- | --- |
| A?, ?1 | None | 1933, 1934 | Ask for the digit on A? |
| A?, ?1 | A2 | 1934 | Quote |
| ?1 | None | 967 | Quote even though A1 and B1 look alike |
| A?, A1 | None | 1933 | Reserve A1 for the clear label |
| A1, A1 | None | None | Hold and reconcile the scans |

## Replay from the repository root

Use Node 22.13 or newer and npm. After dependency installation this runs
locally. No model, account, store connection or real order is involved.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build --workspace @knolo/box --workspace @knolo/exchange --workspace @knolo/mcp
node --test examples/partial-returns/quote.test.mjs examples/partial-returns/smoke.mjs
```

The smoke test builds the [rule](skills/counter/SKILL.md) and [sale](skills/sale/SKILL.md)
in an isolated Box home. It checks the rebuilt image against the recorded
SHA-256 and state root, mounts the pin through `@knolo/mcp`
and calls `knolo_search` twice over the MCP SDK's in-memory transport.

Both searches for `torn labels` produce receipts that verify. Limiting the
search to one hit leaves a required card out, so the example withholds the
quote. With both cards, it reads the contents using `knolo_get` at the same
state root and uses the checkout prices to test the possible totals.
Verification covers the query replay. It cannot tell you whether the
evidence was sufficient or the calculation was right.

## Check the recorded search separately

The [redacted bundle](verification/search.receipt.json) and [verify and cite output](verification/proof.json)
cover the two-hit search. The smoke test checks those outputs and also
exports, verifies and cites fresh receipts using the workspace CLI.
Fresh receipts have their own IDs. To keep the rebuilt pack, run the smoke
test with `--export`. It writes `skills.v5` in the current directory after
the checks pass and refuses to overwrite an existing file.

```sh
cd examples/partial-returns/verification
node ../smoke.mjs --export
node ../../../packages/cli/bin/knolo.mjs receipt verify search.receipt.json --pack skills.v5
node ../../../packages/cli/bin/knolo.mjs receipt cite search.receipt.json --pack skills.v5
```

- SHA-256 `742dc1c8c52fa55aeb2fe7e71c5d7f241628df83249e0ea00a023ec3fcae3c40`
- stateRoot `sha256-1c51e272019869d01e9ef9b7143a8dcb6c0202455631efb480fd60b6ee11c4f8`

## Reuse the matcher

`amounts(paid, labels, returned = [])` takes a map from unique two-character
codes to non-negative integer cents, a list of scans and any codes already
returned. Each scan masks zero or more characters with `?`. A code has
one uppercase ASCII letter and one digit. An empty result means no valid
assignment. Only a one-element result supports a quote. Never use it to
choose a serial number or post a refund.

The search is deliberately bounded to six kits per sale (at most 720
assignments). The [tests](quote.test.mjs) also work in reverse, starting
with pairs of real codes and covering parts of the labels. They check all
512 combinations of two scan patterns and prior returns for K17.

This example and its synthetic data are licensed under [Apache-2.0](../../LICENSE).
See also [sharing a pack](../../docs/guides/pack-share-mount.md)
and [portable receipts](../../docs/guides/receipt-bundle.md).
