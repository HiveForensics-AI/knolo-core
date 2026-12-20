---
name: recorder-chunks
description: Collect recording data and reason about chunk timing.
---

# Collecting recording chunks

Register a `dataavailable` listener before start. Store each `event.data` Blob in order. Do not assemble the final output immediately after calling `stop()`.

Data may arrive when the stream ends, `stop()` or `requestData()` is called, or a requested timeslice elapses. The final `dataavailable` precedes the `stop` event.

Assemble the Blob after `stop`, using the recorder's actual `mimeType`. Timeslice is not an exact clock; delayed events can yield larger chunks. Measure elapsed time separately.

Check immediate stop, timeslice recording, requestData, and stream end. Verify ordering, nonempty output when input exists, and independent duration measurement in target browsers.

Reference: https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/dataavailable_event
