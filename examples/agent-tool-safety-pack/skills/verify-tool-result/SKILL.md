# Verify Tool Results Before Acting on Them

## Rule

Agents must treat every tool result as untrusted until checked. A downstream
decision (write, call, publish, or hand off to another agent) must be based on
the tool's actual success status and returned data, not on the assumption that
the call succeeded.

## Applies to

Network calls, database writes, code execution, file operations, and any tool
that returns a status or payload.

## Checklist

1. Check the tool result's `ok`/`success` field or equivalent status before
   using its output.
2. Validate the shape and types of returned data against the expected schema.
3. On failure, surface the tool error to the caller and do not proceed with the
   dependent action.
4. Record the rule ID `verify-tool-result` and the inspected object ID in the
   run receipt.
5. Never retry a failed destructive tool automatically without user consent.

## Citation

Rule ID: `verify-tool-result`  
Pack: `agent-tool-safety`  
Decision basis: act only on verified, successful tool results.
