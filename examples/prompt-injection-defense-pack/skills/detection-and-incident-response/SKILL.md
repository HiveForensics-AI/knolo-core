# Detection and Incident Response

## Hazard

Prompt injection is often quiet: a call looks valid and the model explains it
confidently. Teams need evidence before an incident, a way to stop damage
quickly, and a regression suite so a fixed attack does not return.

## Detection

1. Log parsed tool calls, not just model text. Compare each call's target,
   arguments, and requested scope with the operator request and policy.
2. Plant canary strings in untrusted documents and tool results that should
   never be used as instructions or secrets. Alert if a canary appears in an
   outbound request, a tool argument, or a new memory write.
3. Monitor for schema changes, new servers, unusual recipient addresses, and
   bursts of denied policy checks.
4. Run a regression suite of direct and indirect payloads against every model,
   prompt, and MCP server change. Report attack success rate and false
   positives separately; do not rely on the model's self-report.

## Response steps

1. Disable the affected MCP server or tool and revoke its credentials.
2. Stop the affected writes and quarantine recent memory or index entries
   with their provenance intact.
3. Verify the pinned image digest and state root of any pack that was used.
4. Rotate secrets that entered the context and notify the data owner.
5. Preserve receipts, logs, and the triggering content span for review; do
   not destroy evidence while cleaning up.
6. Add the payload to the regression suite and re-run it before re-enabling.

A receipt records integrity and replay; it is not proof that a claim is true.
