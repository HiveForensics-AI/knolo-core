---
name: nestjs-validation-pipe-and-dto-whitelist
description: Block mass-assignment attacks and runtime type drift in NestJS by configuring a global ValidationPipe with whitelist, forbidNonWhitelisted, and strict DTOs.
---
# NestJS Strict Input Validation & DTO Hygiene

## API Boundary Contracts
- Register a global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } })` in `nestjs` so unknown properties (like `role: 'admin'`) are rejected with HTTP 400 and implicit string-to-boolean coercions (`"false" -> true`) cannot occur.
- Never reuse raw ORM entities as HTTP request or response DTOs; use explicit request DTO classes plus `@Exclude()`/`@Expose()` response serialization via `ClassSerializerInterceptor`.
- Enforce explicit `@MaxLength()`, `@ArrayMaxSize()`, and `@Min()/@Max()` decorators on every user-controlled input.
