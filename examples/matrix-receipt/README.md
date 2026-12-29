# Two valid receipts, one wrong sign

Both searches return exactly one matrix multiplication recipe. Both portable
receipts verify. Only one recipe computes the integer matrix product.

This example gives a host a small test for separating retrieval integrity
from the truth of a retrieved claim. It reads the numbers from the chunk
named in the verified receipt. The checker never imports a local answer
table or executes retrieved code.

## Replay offline

From the repository root with Node 22 and npm, install and build once.

```sh
npm ci --ignore-scripts --no-audit --no-fund -w @knolo/box -w @knolo/cli --include-workspace-root
npm run build -w @knolo/box
npm run build -w @knolo/mcp
npm run build -w @knolo/exchange
```

The following command needs no registry, account, model or network.

```sh
node examples/matrix-receipt/replay.mjs
```

It mounts the included image over stdio with a temporary home and a
read-only policy. For each search it exports a fresh caller-redacted
receipt, verifies both the fresh and saved bundles against the image,
compares their hit IDs, cites the saved bundle and fetches the chunk
with `knolo_get`. Any unexpected result fails the run.

To rebuild from the two Markdown sources, use a separate checkout with
no `verification/` directory in this example and pass `--record`. This
uses Knolo Box and refuses to replace the saved directory. New builds
can produce different pins and receipt IDs. For the underlying commands
see [pack sharing](../../docs/guides/pack-share-mount.md) and
[receipt bundles](../../docs/guides/receipt-bundle.md).

## Recorded results

Both checks returned `ok: true` and `integrity: record-and-replay`.

| Query        | Receipt                     | Integer check                                        |
| ------------ | --------------------------- | ---------------------------------------------------- |
| exactseven   | qr_ad66b3549f9446d09194d1b6 | 64/64 coefficients, then 4096/4096 after composition |
| flippedseven | qr_3f04f20f68fe4e34890ed87c | 62/64 coefficients                                   |

The [pin](verification/pins.json) and both `receipt cite` results identify the same image.

```text
byteSha256  fd808682606feae9875308aa18ca0abb879dfe3c0fda4d5e708e01e6049109e2
stateRoot   sha256-2e93c467f8df193b2fba20629ffb3f5d2973ddfb90d57e49ac0e78d00d1a15d4
exactseven bundleSha256    sha256-8163c4b85a9475e38c0f138b20a405c6ef86dfbd6b684dceeb87490d860d3797
flippedseven bundleSha256  sha256-67168dd29a4e661cf1ae03194b8fb7ae2258fb92d7dfe12176ecf55ffa7e43e6
```

## Why the negative control matters

Use zero-based indices. Let the left matrix contain just a one at
(0,0) and the right just a one at (1,1). The expected product is zero.
The altered recipe returns 2 in the top left. Moving the left one to
(0,1) gives a second error in the same output position. Modulo two
both discrepancies disappear.

The checker evaluates every pair of input basis matrices and every
output position. Bilinearity makes this exhaustive. The composed
scheme applies Strassen's seven products twice, once on blocks and once
inside each block. This checks a known construction. It makes no
claim about the minimum product count.

Code, authored pack text and fixtures are licensed under
[Apache-2.0](../../LICENSE).
