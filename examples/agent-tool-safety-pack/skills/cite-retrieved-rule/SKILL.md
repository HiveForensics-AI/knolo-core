# Cite the Rule Used for Each Decision

## Rule

Agents must cite the rule ID from the mounted Knowledge Image that governs each
decision, so a reviewer can replay which rule was retrieved and why the action
was allowed or held. A decision without a rule citation is not auditable.

## Applies to

Every agent decision made against a retrieved rule card, including allow, hold,
and block outcomes.

## Checklist

1. Retrieve the governing rule from the pinned `skills.v5` image before acting.
2. Attach the rule ID (for example `no-secret-echo`) and the pack pin
   (`sha256` / `stateRoot`) to the run receipt.
3. When holding or blocking, name the specific rule and condition that caused
   the outcome.
4. Never summarize a rule from memory; quote the retrieved rule text.
5. Include the verified-answer bundle (`knolo receipt cite`) with the answer.

## Citation

Rule ID: `cite-retrieved-rule`  
Pack: `agent-tool-safety`  
Decision basis: every decision cites the retrieved rule and its pack pin.
