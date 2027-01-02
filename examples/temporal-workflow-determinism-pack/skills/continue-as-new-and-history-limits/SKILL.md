# Continue-As-New, History Bounds & Payload Caps

## Hard Server Limits
Temporal enforces strict limits on Event History size and count (typically warnings at 10,240 events / 10 MB and hard termination at 51,200 events / 50 MB). Single payloads (activity inputs, results, signals) are capped at 2 MB by default.

## Avoiding History Blowup
- Long-running entity workflows (polling loops, cron-like schedulers, actor loops) must check `workflowInfo().continueAsNewSuggested` or track iteration counts and call `continueAsNew(...args)`.
- Before calling `continueAsNew`, drain all pending Signal and Update handlers (`condition(() => allHandlersFinished())`) so buffered signals are not dropped on handoff.
- Carry over only compact state; store large artifacts in object storage and pass content-addressed digests or URIs in payloads.

## Activity Retry & Heartbeat Discipline
- Set `startToCloseTimeout` on every Activity (never rely on infinite execution).
- For activities running longer than 60 seconds, emit periodic heartbeats with progress checkpoints and configure `heartbeatTimeout` so crashed workers fail over quickly.
