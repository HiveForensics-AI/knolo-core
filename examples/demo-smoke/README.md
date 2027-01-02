# Demo smoke

Offline smoke test for the four `run.mjs` demo examples:
[composition-v1](../composition-v1), [cortex-v1](../cortex-v1),
[kite-policy](../kite-policy) and [kar-coverage](../kar-coverage).

Each demo is a plain script. Nothing re-ran them after a workspace build, so a
core change that broke one (a renamed export, a changed verdict literal, a
tamper code, a certificate root derivation) would only surface when a user
copied the command out of the demo's README and it failed in their checkout.

The smoke runs each demo the way its README documents it — from the repository
root, after `npm run build --workspace @knolo/core` — in a throwaway sibling
copy of the example directory, so the artifacts the demos write beside
`run.mjs` never touch the working tree. It asserts the output contract each
README promises (the verdicts, disposition lines and tamper codes) and that
the pinned artifacts a demo regenerates stay byte-identical to the shipped
copies, so the committed files can never silently drift from the code that
produces them.

```bash
npm run build --workspace @knolo/core
node examples/demo-smoke/smoke.mjs
```

The root `npm test` runs it too. No network is required.
