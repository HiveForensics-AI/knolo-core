# Deno Least-Privilege Runtime Permissions, Lockfiles & JSR Package Hygiene Knowledge Pack

Secure JavaScript/TypeScript runtime engineering for Deno scoped --allow-* flags, deno.lock integrity, JSR publishing, and Node/npm compatibility boundaries.

## Included Skills
- `deno-least-privilege-permissions` - Scoped --allow-net/--allow-read/--allow-env Flags & Banning --allow-all in Prod
- `deno-lockfile-jsr-and-frozen-ci` - Committed deno.lock, --frozen=true in CI & Pinned JSR/npm Specifiers
- `deno-web-standards-and-graceful-serve` - Deno.serve() AbortSignal Shutdown, Built-in Lint/Fmt/Test & Vendor Caching

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b1c744db2aaf4a6db84921f362e7cbc5fa7f94728f0e751f63d7cb1e0eaeaf6d`)
- Verified `stateRoot`: `sha256-ffb1ce4d627eb128a8266cd30969ce4c456d5ef6e70f79b41af0c31f12d86ac4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/deno-permissions-jsr-fresh-pack/build.mjs
node examples/deno-permissions-jsr-fresh-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
