---
name: nestjs-di-scope-and-circular-deps
description: Keep NestJS latency and GC low by avoiding Scope.REQUEST provider bubbling and using AsyncLocalStorage (nestjs-cls) for per-request context.
---
# Dependency Injection Scoping & Module Hygiene

## Architecture Rules
- Avoid `Scope.REQUEST` on shared services—a single request-scoped provider bubbles up the entire DI chain, forcing NestJS to re-instantiate controllers and services on every HTTP request; store `requestId`/`tenantId` in Node `AsyncLocalStorage` (`nestjs-cls`) instead.
- Eliminate `forwardRef()` circular dependencies by extracting shared domain interfaces/services into a lower-level module rather than coupling feature modules bidirectionally.
- Validate environment variables once at boot inside `ConfigModule.forRoot({ validate })` with Zod/Joi so missing secrets fail fast on startup.
