# Varnish Cache VCL Grace Mode, Request Coalescing & Ban Lurker Hygiene Knowledge Pack

Edge caching architecture patterns for Varnish VCL grace/keep TTLs, hit-for-miss anti-serialization, and ban lurker memory control.

## Included Skills
- `varnish-grace-keep-and-coalescing` - VCL Grace Mode, Background Refresh & Request Coalescing
- `varnish-hit-for-miss-and-cookie-stripping` - Hit-For-Miss Protection, Cookie Normalization & Vary Discipline
- `varnish-ban-lurker-and-xkey-invalidation` - Ban Lurker Friendly Bans, Surrogate Keys (xkey) & Storage Limits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 58bc0261dabf23f134d2945faf41ebc111f1582987ff49118e3bed940c1c9fd6`)
- Verified `stateRoot`: `sha256-bbf4f5637c13216e66b469154fea98fbc079fd6bf1d7996297008764305f1e42`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/varnish-vcl-grace-saint-caching-pack/build.mjs
node examples/varnish-vcl-grace-saint-caching-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
