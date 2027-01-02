# Subscription Modes, Key_Shared Ordering & Dead-Letter Policies

## Preventing Backlog Blowup & Poison-Pill Loops
- Use `Key_Shared` subscriptions with `CONSISTENT_HASH` sticky ranges when you need horizontal consumer scaling while preserving strict per-key ordering; always attach an explicit `deadLetterPolicy` (`maxRedeliverCount`, `deadLetterTopic`) so one poison message does not block its key hash range indefinitely.
- Set explicit namespace `backlogQuota` (`producer_request_hold` or `consumer_backlog_eviction`) and `messageTTLInSeconds` so abandoned test subscriptions cannot pin petabytes of un-reclaimable ledgers in BookKeeper.\n