# CI fixture: `knolo-verify` + `knolo receipt verify`

This example verifies a committed portable receipt bundle (`query.receipt.json`)
against its pinned V5 Knowledge Image ([`../glama/demo.v5`](../glama/demo.v5))
using the [`knolo-verify`](../../.github/actions/knolo-verify/README.md)
GitHub Action with `@knolo/cli@6.2.11`.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, `stateRoot`, `policyRoot`, query replay,
and authorization decision offline without contacting a registry or rebuilding
the image.

## Files

- `knolo-receipt-verify.yml`: example GitHub Actions workflow pinning
  `cli-version: '6.2.11'` and passing `receipt-bundles:` to `knolo-verify`.
- `query.receipt.json`: redacted `knolo-receipt-bundle-v1` fixture generated
  against `examples/glama/demo.v5` and `examples/glama/policy.json`.
- `test.mjs`: offline test harness that runs `.github/actions/knolo-verify/run.mjs`
  against both the valid bundle (must pass) and a tampered copy (must fail
  closed with exit code `1`), plus `knolo receipt cite`.
- `generate.mjs`: regenerates `query.receipt.json` if `examples/glama/demo.v5`
  changes.

## Run offline

From the repository root after building `@knolo/core`:

```bash
npm run build --workspace @knolo/core
node examples/ci-receipt-verify/test.mjs
```

To verify the bundle directly with the published CLI:

```bash
npx -y @knolo/cli@6.2.11 receipt verify \
  examples/ci-receipt-verify/query.receipt.json \
  --pack examples/glama/demo.v5
```

See [Portable receipt bundle](../../docs/guides/receipt-bundle.md) for the
bundle format and `--redact` behavior.
