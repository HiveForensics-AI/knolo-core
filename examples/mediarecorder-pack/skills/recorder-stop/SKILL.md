---
name: recorder-stop
description: Stop MediaRecorder and release microphone resources safely.
---

# Stopping a recording

Install `dataavailable`, `stop`, and error listeners before starting. Guard against repeated stop requests and check recorder state before calling `stop()`.

`stop()` queues final delivery; wait for the `stop` event, after the final `dataavailable`, before assembling output. Handle errors and unexpected stream end rather than reporting a successful recording unconditionally.

Once finished, stop each acquired track and revoke any object URL when no longer needed. If permission resolves after cancellation, stop the late stream instead of starting a recorder.

Check normal stop, repeated clicks, source ending, error, and cancellation while permission is pending. Confirm final event order and resource cleanup in each path.

Reference: https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/stop
