---
name: microphone-permission
description: Diagnose browser microphone acquisition before starting a MediaRecorder.
---

# Microphone permission and acquisition

A recorder needs a MediaStream. Request audio with `navigator.mediaDevices.getUserMedia({ audio: true })` from a secure context and handle the returned promise. Do not assume that the browser will resolve it immediately: the user may ignore the permission prompt.

## Diagnose

- If `navigator.mediaDevices` is unavailable, check the context and browser support before requesting a stream.
- A `NotAllowedError` may indicate denied access or a policy restriction; a `NotFoundError` may indicate no matching device. Report the failure rather than treating it as a silent recording.
- Keep the UI in a pending state while permission is undecided, and offer a way to abandon the flow. If a late promise resolves after abandonment, stop its tracks instead of starting a recording.
- Only construct the recorder after the stream resolves. If construction or startup fails, stop the acquired tracks during cleanup.

## Checks

Exercise an allowed request, a denied request, an unavailable device and a prompt left unanswered. Verify that no recorder is started on failure and that a late stream is released after cancellation. Test in the actual browser and embedding context; permission policy can differ there.

Reference: https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
