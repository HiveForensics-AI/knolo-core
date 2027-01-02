# Temporal Replay Determinism & Side Effects

## Core Rule
Workflow code must be strictly deterministic across replays. Every time a worker restarts or evicts a sticky cache entry, Temporal replays the full Event History from the first event and checks that generated commands match recorded events in order.

## Common NonDeterministicError Triggers
- Calling wall-clock time (`Date.now()`, `time.Now()`) or unseeded RNG (`Math.random()`, `crypto.randomUUID()`) directly inside workflow code instead of `workflow.now()`, `workflow.SideEffect`, or deterministic workflow UUID helpers.
- Iterating over Go maps directly without sorting keys first before scheduling activities or child workflows.
- Mutating shared global variables or issuing network/filesystem I/O outside an Activity.
- Changing the order, type, or removal of `ActivityTaskScheduled`, `TimerStarted`, or `StartChildWorkflowExecution` commands while open executions exist on older histories.

## Audit Checklist
1. Verify all external I/O, HTTP calls, DB queries, and non-deterministic clock reads execute inside Activities or Local Activities.
2. Confirm workflow tests include a `WorkflowReplayer` check against production JSON event histories before deployment.
3. Ensure `NonDeterministicError` causes task failure (retry) rather than silent workflow failure unless explicitly configured.
