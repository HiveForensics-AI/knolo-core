---
name: relay-proxy-and-sdk-resilience
description: Eliminate per-pod streaming fan-out and guarantee safe fallback defaults with LaunchDarkly Relay Proxy.
---
# LaunchDarkly Relay Proxy HA, Redis Store & Offline Fallbacks

## High-Availability Flag Evaluation
- Deploy the `launchdarkly` Relay Proxy in daemon mode backed by Redis/DynamoDB for serverless functions and large Kubernetes fleets so cold starts read cached flag rules locally without opening thousands of outbound SSE streams.
- Initialize the server SDK once per process as a singleton, wait with a bounded startup timeout (`waitForInitialization`), and pass conservative fail-safe default values to every `variation()` call.
