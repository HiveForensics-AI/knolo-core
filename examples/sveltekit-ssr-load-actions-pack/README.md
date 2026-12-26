# SvelteKit Universal vs Server Load Functions, Form Actions & CSRF Protection Knowledge Pack

Full-stack SvelteKit engineering rules for server/universal load isolation, progressive-enhancement form actions, cookie auth hooks, and SSR safety.

## Included Skills
- `sveltekit-server-load-and-secret-isolation` - Server vs Universal load(), $env/static/private & Avoiding Shared SSR State
- `sveltekit-form-actions-and-csrf` - Progressive Form Actions, fail() Validation & Origin CSRF Verification
- `sveltekit-hooks-streaming-and-error-boundaries` - hooks.server.ts Sequence, Streaming Promises & Sanitized handleError

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 98abde2c7457923adb192e40ca08bde5a6a83877c944e4a7aba6245e9c46e2c1`)
- Verified `stateRoot`: `sha256-6db8336bec00d5a933501cd6ea16faa2268ac78dfd74b159132b58050fb89691`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sveltekit-ssr-load-actions-pack/build.mjs
node examples/sveltekit-ssr-load-actions-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
