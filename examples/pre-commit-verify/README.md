# Local `pre-commit` Hook for Knolo Artifacts

This example runs pinned local integrity checks on committed V4 packs, V5
Knowledge Images, and portable `knolo-receipt-bundle-v1` files **before**
`git commit` succeeds. It complements the GitHub Actions
[`knolo-verify`](../../.github/actions/knolo-verify/README.md) workflow by
catching tampered or out-of-sync artifacts locally on Windows, Linux, and macOS
without requiring bash, `jq`, or network access.

Verification checks integrity against declared evidence. It does not mean a
claim is true or proven.

## Files

- `check-knolo-artifacts.mjs`: zero-dependency Node.js (`>= 20`) runner that
  invokes `knolo verify`, `knolo v5 health`, and `knolo receipt verify` without
  a shell, rejects symlinks and repository-root escapes, validates config keys
  strictly with fatal UTF-8 decoding, and fails closed on any error.
- `.pre-commit-hooks.yaml`: hook metadata for the `pre-commit` framework.
- `.pre-commit-config.example.yaml`: copy-paste local hook configuration.
- `knolo-precommit.example.json`: working example config pointing at the
  repository's committed V4 pack, V5 image, and redacted receipt bundle.
- `smoke.mjs`: offline end-to-end test covering the clean path, `--staged`
  filtering, and fail-closed negative controls (tampered pack/image/bundle,
  path traversal, unknown config keys, and missing files).

## Quick start

1. Install the pinned CLI globally (no lifecycle scripts):

   ```bash
   npm install --global --ignore-scripts @knolo/cli@6.2.14
   ```

2. Copy `knolo-precommit.example.json` to `knolo-precommit.json` and update
   the paths to your committed artifacts.

3. Run manually across all configured artifacts:

   ```bash
   node examples/pre-commit-verify/check-knolo-artifacts.mjs \
     --config examples/pre-commit-verify/knolo-precommit.example.json
   ```

4. Or wire it into `pre-commit` by copying `.pre-commit-config.example.yaml`
   to `.pre-commit-config.yaml` and running `pre-commit install`. When
   `--staged` is passed, only configured artifacts present in
   `git diff --cached` are checked, and verification runs against the exact
   staged git index blobs (exported to a temporary directory and cleaned up
   afterward, refusing symlinks, unmerged stages, and untracked paired packs)
   rather than working-tree files. If either a receipt bundle or its paired
   image is staged, that bundle is re-verified against the indexed image.

## Run offline smoke test

From the repository root after building `@knolo/core`:

```bash
npm run build --workspace @knolo/core
node examples/pre-commit-verify/smoke.mjs
```

See [Portable receipt bundle](../../docs/guides/receipt-bundle.md) for the
`knolo-receipt-bundle-v1` format and `--redact` behavior.
