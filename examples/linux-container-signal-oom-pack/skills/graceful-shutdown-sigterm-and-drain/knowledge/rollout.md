# Reconstruct a failed rollout

Exercise a canary under concurrent traffic with three clients. Open a new connection per request, reuse one HTTP keep-alive connection, and hold a slow request open across deletion. Record request IDs and completion status on both sides of the proxy.

1. Capture the Pod UID, deletion timestamp, actual grace period, hook start and finish, and the stop signal configured by the runtime. Use a common time base across logs and monotonic durations inside the process.
2. Record changes in readiness, EndpointSlice conditions, last new connection, last new request on an existing socket, handler entry, active requests, final commit and exit. Mark missing observations explicitly.
3. Classify failures. New sockets after readiness drops suggest propagation delay. New requests on an old socket implicate connection draining. A handler that starts late after a long hook has less budget. A handler that never starts warrants checking PID 1 and the selected signal.
4. If the process exits with 137 near the deadline, look for runtime kill events and memory evidence from the same container. The exit code alone cannot identify the sender. If the process exits early but clients see resets, inspect proxy lifetime and dependency closure.

Repeat the rollout with the same mix. Require completion of every admitted short request, predictable cancellation of over-budget work, no duplicate durable writes and measurable time left before forced termination. Track the worst drain time across replicas, including one under CPU pressure.
