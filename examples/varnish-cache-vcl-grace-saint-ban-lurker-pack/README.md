# Varnish Cache VCL Grace Mode, Request Coalescing, Ban Lurker & Hit-for-Miss Pack

Original Apache-2.0 engineering runbook covering Varnish VCL grace/keep stale serving, request coalescing, ban-lurker friendly invalidation, and cookie normalization.

## Included Skills
- `grace-mode-and-request-coalescing` - Stale-While-Revalidate Grace Mode & Thundering-Herd Coalescing
- `ban-lurker-and-malloc-sizing` - Ban-Lurker Friendly Invalidation & Memory Sizing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a1e4da2556ae3a70a59bf0b1f200dd45954afbd5041790660b37152f10370d57`)
- Verified `stateRoot`: `sha256-97b28006fcec793388e3f7d0f0bef5966bb45584c0595c5aa5a94274291d55cb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/varnish-cache-vcl-grace-saint-ban-lurker-pack/build.mjs
node examples/varnish-cache-vcl-grace-saint-ban-lurker-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
