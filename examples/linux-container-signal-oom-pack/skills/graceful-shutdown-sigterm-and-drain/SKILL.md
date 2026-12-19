---
name: graceful-shutdown-sigterm-and-drain
description: Budget a Kubernetes termination deadline across route propagation, connection draining and durable work.
---

# Design a bounded shutdown

Use this when rolling updates produce resets, duplicated jobs or exits with code 137. Track three clocks separately. The control plane processes deletion, downstream routers refresh their targets, and the application shuts down. The last two can overlap in either order.

## Establish the real deadline

Dockerfile `STOPSIGNAL` selects the preferred stop signal. Inspect the deployed image and runtime settings. A supported Kubernetes lifecycle stop signal override can change it. With the common SIGTERM default, ensure the process that receives TERM starts an idempotent drain. SIGKILL cannot be handled.

On normal Pod deletion, `terminationGracePeriodSeconds` covers the `preStop` hook and application shutdown together. The kubelet runs a configured hook before asking the runtime to signal that container when grace is available. At expiry, remaining processes risk SIGKILL. Do not budget for a possible short hook extension. Forced deletion, node loss and OOM can bypass graceful cleanup entirely.

For a 40 second grace period, allow 5 seconds for a measured routing lag and hook overhead, 25 for in-flight work, 5 for final persistence and 5 for scheduling delays. If the hook actually takes 12 seconds, the application cannot count on 30 seconds of work plus the margin. Bound the hook and set an earlier internal deadline. Account for proxy or sidecar shutdown ordering if they carry final writes.

## Let traffic converge

During deletion the EndpointSlice controller normally marks the endpoint terminating and unready for ordinary routing. Updates propagate asynchronously. A proxy may keep existing upstream connections, a client may cache addresses and a load balancer may use its own probes.

A short `preStop` sleep can keep the server available while routing catches up. Measure the interval from deletion to the last new arrival first. A sleep consumes grace and gives no acknowledgement from clients. Where possible, enter a quiescing state through a local hook, fail readiness, keep liveness healthy and serve stragglers for a bounded interval. Signal handling must also work if the hook never runs.

## Drain in an order that preserves work

1. Stop pulling new jobs. Stop accepting new connections after the routing window. Close idle keep-alive sockets. A closed listener alone leaves existing sessions usable.
2. For HTTP/1.1, arrange for in-flight responses to finish and signal connection close. For HTTP/2, use the server's graceful GOAWAY support and let accepted streams complete. Bound WebSocket sessions and long uploads explicitly.
3. Keep dependencies alive while handlers finish. Commit durable results before acknowledging a queue item. Release or let a lease expire for unfinished work. Make retries safe with a durable idempotency key.
4. At the internal cutoff, cancel outstanding operations, flush with a timeout, close pools and exit. Repeated stop signals must never restart the countdown.

Check the [Pod termination flow](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-termination), [container lifecycle hooks](https://kubernetes.io/docs/concepts/containers/container-lifecycle-hooks/) and [Docker stop signal](https://docs.docker.com/reference/dockerfile/#stopsignal).

See the [incident runbook](knowledge/rollout.md).

When using this guidance, cite the pinned state root and query receipt ID. A receipt is an integrity check. It does not mean a claim is proven. Include the observations that support the diagnosis.
