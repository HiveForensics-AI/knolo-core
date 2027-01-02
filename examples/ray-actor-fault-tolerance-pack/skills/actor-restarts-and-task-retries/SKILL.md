# Ray Actor Restarts & MaxTaskRetries Semantics

## Default Failure Behavior
By default, Ray sets `max_restarts=0` and `max_task_retries=0` for actors: if a worker node dies or an actor process OOMs, any pending or future calls fail permanently with `RayActorError`.

## Safe Recovery Configuration
- For stateless or checkpointed actors, configure `@ray.remote(max_restarts=3, max_task_retries=2)` so Ray automatically reconstructs the actor on a healthy node and retries in-flight actor calls (`MaxTaskRetries`).
- **Idempotency Requirement:** Retried actor methods may execute more than once if the worker died after applying a side effect but before returning the reply. Make retried actor methods idempotent (e.g., keyed by request/step ID) or use `max_task_retries=0` for non-idempotent mutations.
- Distinguish application exceptions (`RayTaskError`, not retried by default unless `retry_exceptions=True`) from system/node failures (`WorkerCrashedError`, `NodeDiedError`).
