# NestJS Request-Scoped Provider Traps, ValidationPipe Whitelisting & Graceful Shutdown Knowledge Pack

Enterprise Node.js/TypeScript backend standards for NestJS dependency injection scoping, strict DTO ValidationPipe, exception filters, and shutdown hooks.

## Included Skills
- `nestjs-validation-pipe-and-dto-whitelist` - Global ValidationPipe (whitelist + forbidNonWhitelisted) & Class-Transformer Safety
- `nestjs-di-scope-and-circular-deps` - Avoiding Scope.REQUEST Bubbling, AsyncLocalStorage Context & Circular DI Elimination
- `nestjs-shutdown-hooks-and-exception-filters` - enableShutdownHooks(), Safe Exception Filters & Fastify Adapter Tuning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 25ad0283dea5ccaa9eb329a663f7d91d2851dad7eae47a36f28302f545e660ae`)
- Verified `stateRoot`: `sha256-7ddaccd38b3fe739252d29406a672f2de26dbe1f12067dc6916bfa52ac62dd1b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nestjs-di-interceptors-pipes-pack/build.mjs
node examples/nestjs-di-interceptors-pipes-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
