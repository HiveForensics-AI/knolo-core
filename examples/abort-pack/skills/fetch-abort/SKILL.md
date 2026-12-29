---
name: fetch-abort
description: Cancel fetch and handle body-read failures without treating cancellation as server rollback.
---
# Cancel a fetch
Create a fresh AbortController for each independently cancellable operation. Pass its signal to fetch and call abort when the operation is no longer needed. A signal remains aborted; reusing it causes a new fetch to reject immediately.

Fetch may resolve once response headers arrive, before the body is consumed. Aborting after that can make a subsequent body read reject. Check response.ok for HTTP errors separately; fetch does not reject merely because the server returned an error status. Do not assume abort undoes a request already received by the server.

Handle the rejection near the operation. Default abort uses an AbortError; a custom abort reason may be another value, so do not classify all errors only by name. Avoid displaying cancellation as a successful response or silently swallowing unrelated network errors.

## Checks
Exercise cancellation before starting, while waiting for headers, and after headers but before body consumption. Use a controlled local server and distinguish observed outcomes from assumptions. Confirm a fresh controller is used for retry.

Source: https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal
Source: https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch
