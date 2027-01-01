# When a verified receipt belongs to the wrong customer

Two fictional customers share the name Cedar Studio. A support agent is asked
how long to hold a replacement order for **North, account N104**. Three
perfectly valid receipts are available. Only one belongs to the current
account revision.

| Source | Hold | Verifies against its own image | Use for N104 now |
| --- | --- | --- | --- |
| [North, revision 2](north-current/dispatch.md) | 48 hours | Yes | Yes |
| [North, revision 1](north-previous/dispatch.md) | 24 hours | Yes | No, superseded |
| [South, revision 2](south-current/dispatch.md) | 72 hours | Yes | No, different account |

## Run the offline check

From the repository root, install the workspaces and build once with
`npm ci` and `npm run build`. Then run:

```sh
node examples/crm-receipt-scope/smoke.mjs
```

No model, account, token, or network connection is needed for the check.
The script builds three separate V5 images with Knolo Box. Each gets an
isolated MCP mount with a single synthetic file and no private scopes.
It searches for `dispatch hold` over stdio, checks the returned excerpt,
exports a caller-redacted receipt, replays it with `knolo receipt verify`,
and checks the bundle digest returned by `knolo receipt cite`. Temporary
images, configs, and audit records are removed on exit.

[Sample output](sample-output.json) records the verify and cite results,
including all three SHA-256 and stateRoot pins. Receipt IDs and bundle
digests can change between runs. The image pins must remain identical.

## What to check in an application

1. Use the authenticated account to look up the current pin in a trusted
   catalog. This fixture uses the checked-in North revision 2 pin.
2. Verify the receipt against the image. The two cross-image replays in
   this example must fail, even though all three original replays pass.
3. Compare the verified citation's image digest and state root with the
   expected pin before using the answer. Taking the expected value from
   the incoming receipt would silently accept all three.

This checks image identity and query replay. It cannot decide whether the
source is true or whether a generated answer accurately summarizes it.
Here each image represents one account revision. A shared multi-account
image would also need checks at the record level.

All three records are original synthetic examples under the repository's
[Apache-2.0 license](../../LICENSE).
