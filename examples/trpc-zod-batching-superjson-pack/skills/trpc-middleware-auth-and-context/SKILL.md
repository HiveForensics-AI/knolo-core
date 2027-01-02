---
name: trpc-middleware-auth-and-context
description: Enforce authentication and tenant authorization systematically in tRPC using reusable protectedProcedure middleware and strict context narrowing.
---
# tRPC Middleware & Authorization Contracts

## Security Invariants
- Keep `createContext` fast and minimal (parse/verify session token once without throwing on public routes), then enforce authentication in `protectedProcedure = t.procedure.use(isAuthed)` which narrows `ctx.user` to non-null and throws `TRPCError({ code: 'UNAUTHORIZED' })` in `trpc`.
- Check resource-level ownership/tenant authorization inside every procedure (`where: { id: input.id, tenantId: ctx.user.tenantId }`)—authentication middleware alone does not stop IDOR.
- Never leak raw database or stack-trace errors to clients: sanitize unexpected errors in `errorFormatter` / `onError` while logging full details server-side.
