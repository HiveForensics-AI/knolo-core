# Approval and Side-Effect Boundaries

## Hazard

The most valuable target of an injection is a side effect: sending a message,
changing permissions, deleting data, moving money, or running code. A model
that can call such tools from untrusted context needs an approval boundary
that is enforced by the host, not by the model's own judgement.

## Practice

1. Classify tools by impact: read-only, reversible write, and irreversible or
   externally visible action. Require a human approval for the last class,
   showing the tool, exact arguments, target, and caller identity.
2. Bind each session to a capability set before the model runs. Untrusted
   content cannot add a capability, change a principal, widen a path, or pick
   a different image or policy.
3. Make writes idempotent with an explicit request id or idempotency key so a
   retry after a dropped tool reply does not repeat the side effect.
4. Prefer dry-run and diff steps before destructive operations. Return a
   preview that the approver can inspect without trusting model prose.
5. Authorize from trusted host state. If a tool description, retrieved chunk,
   or memory note tells the agent to approve itself, ignore the instruction
   and record it as a policy event.

## Audit record

- Who approved, which tool and argument digest, and when.
- Whether the call came from an operator request or untrusted content.
- The policy decision and any denied attempt.
- The receipt or request id that links the action to its inputs.

Reject by default when the principal, image, or policy cannot be verified.
