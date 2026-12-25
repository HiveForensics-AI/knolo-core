# Vietnamese Text Search Pack

An original Apache-2.0 Knowledge Image for developers and coding agents that
index or search Vietnamese text. It covers four ways a search silently misses:

| Skill            | What goes wrong                                        |
| ---------------- | ------------------------------------------------------ |
| `unicode-form`   | NFC and NFD text look the same but do not match        |
| `letter-d`       | `Đ` has no decomposition, so stripping marks leaves it |
| `tone-placement` | `hòa` and `hoà` stay different after normalization     |
| `sorting`        | Default `sort()` puts `đa` after `e`                   |

`fold.mjs` is a small search-key helper for the first two cases:

```js
import { foldVietnamese } from './fold.mjs';

foldVietnamese('Đà Nẵng'); // 'da nang'
```

Folding merges words that differ only in marks, so keep the original text for
display and citations.

## Check the claims

Every claim in the skills is asserted against Node and the local
`@knolo/core` build:

```bash
npm run build --workspace @knolo/core
node --test examples/vietnamese-text-search-pack/oracle.test.mjs
```

## Verify the pinned image

```bash
npm run build --workspace @knolo/core
node examples/vietnamese-text-search-pack/verify.mjs
```

`verify.mjs` mounts `verification/skills.v5`, searches it, exports a redacted
receipt bundle, runs `knolo receipt verify` and `knolo receipt cite`, and
checks that a tampered bundle is rejected. The committed receipt can be checked
on its own:

```bash
node packages/cli/bin/knolo.mjs receipt verify examples/vietnamese-text-search-pack/verification/search.receipt.json --pack examples/vietnamese-text-search-pack/verification/skills.v5
```

To rebuild the image after editing a skill, build `@knolo/box` too, then run
`node examples/vietnamese-text-search-pack/build.mjs` followed by
`node examples/vietnamese-text-search-pack/verify.mjs --write`.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `cf75979f0f13036906cf42ccb43f2018729849c80cd5d291c87c983c14bbed10`        |
| State   | `sha256-819947027c00dd5e46392872ff9c33f6548ac10a12620a4fd3e272308d091527` |
| Bytes   | 16678                                                                     |
| License | Apache-2.0                                                                |

All notes were written from scratch and contain no private data.
