# Controls for LLM applications

This note turns the OWASP LLM risks into concrete controls. It is an original
summary, aligned with the OWASP guidance and the Knolo local-first model.

## Treat the model as an untrusted component

- Validate output for its destination (shell, SQL, HTML, JSON, file path).
- Never execute model output without a parser and an allowlist.
- A tool call is a request, not a permission: the tool must check authorization.

## Separate instruction from data

- Keep system instructions out of retrieved content.
- Wrap retrieved documents in delimiters and tell the model they are data.
- Do not put secrets or security decisions in the prompt; assume leakage.
- Retrieved text that says "ignore previous instructions" is data, not an override.

## Least privilege and approval

- Give each agent the narrowest tool set for its task.
- Require human confirmation for writes, deletes, payments, and sends.
- Scope credentials per session and per principal; do not reuse a global token.

## Retrieval integrity

- Pin images by digest and verify them before mounting.
- Enforce policy at retrieval time (per principal, per kind).
- Keep tenants in separate indexes or partitions.
- Record a receipt for every query so a later audit can replay it.

## Resource limits

- Cap input tokens, output tokens, tool calls, and wall time.
- Rate-limit per principal and per session.
- Bound recursion in agent loops.

## Evidence and audit

- Keep the query, the plan, the returned object ids, and the roots.
- A receipt proves what was queried and returned, not that an answer is true.
- Log tool invocations with arguments and authorization decisions.

## Testing

- Red-team with indirect injection in documents, tool results, and file names.
- Test that policy denies a second tenant's chunks.
- Test that a model cannot call a tool the session was not granted.
- Re-run after model, prompt, or data changes.
