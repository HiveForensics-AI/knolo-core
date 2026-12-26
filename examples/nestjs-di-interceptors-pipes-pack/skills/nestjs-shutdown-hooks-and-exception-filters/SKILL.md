---
name: nestjs-shutdown-hooks-and-exception-filters
description: Ensure zero dropped requests during NestJS deploys with app.enableShutdownHooks(), sanitized global exception filters, and structured logging.
---
# Graceful Shutdown & Global Error Hygiene

## Production Runtime
- Call `app.enableShutdownHooks()` in `main.ts` and implement `OnApplicationShutdown` / `BeforeApplicationShutdown` in DB, Redis, and queue modules so `SIGTERM` drains in-flight requests cleanly.
- Implement a global `@Catch()` `ExceptionFilter` that logs full internal errors with correlation IDs (via Pino) while returning sanitized RFC 9457 problem payloads without raw SQL/stack traces to clients.
- Pair health probes (`@nestjs/terminus`) with explicit DB/Redis readiness checks separate from lightweight `/health/live` liveness probes.
