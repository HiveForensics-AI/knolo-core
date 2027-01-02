# Angular Signals, Zoneless Change Detection & SSR TransferState Hydration Knowledge Pack

Modern Angular architecture patterns for Signal-based reactivity, zoneless OnPush performance, RxJS subscription cleanup, and SSR TransferState caching.

## Included Skills
- `angular-signals-onpush-and-zoneless` - Signals, computed(), OnPush Strategy & Zoneless Change Detection Readiness
- `angular-rxjs-cleanup-and-switchmap` - takeUntilDestroyed(), switchMap Race Safety & toSignal() Interop
- `angular-ssr-hydration-and-transfer-state` - Non-Destructive Hydration, HttpClient TransferState & Browser-Only Guards

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: efc8055f2b62365b69530f492f5944b81d33d92889625171a354c5cb35fd5efc`)
- Verified `stateRoot`: `sha256-744d482e47633d34195d4359c4491e2c4b42d04f6eebc84d7aa10d7c185f724f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/angular-signals-zoneless-ssr-pack/build.mjs
node examples/angular-signals-zoneless-ssr-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
