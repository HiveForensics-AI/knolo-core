---
name: clipboard-text
description: Handle asynchronous text copy and paste results without conflating empty data and errors.
---
# Text clipboard operations
In a secure context, navigator.clipboard.writeText(value) returns a promise that resolves after the system clipboard is updated. Show a copied state only after resolution; on rejection offer a manual selection or copy path.
navigator.clipboard.readText() resolves to a string. An empty string can mean the clipboard is empty, contains no text, or no textual representation is available. It is not the same as a rejected promise.
A read may reject with NotAllowedError when access is disallowed, or NotFoundError when text is indicated but cannot be provided. Catch and surface failure rather than overwriting user data with an assumed empty value.
Treat pasted content as untrusted input. Validate it for the destination and avoid interpreting it as HTML merely because it came from the clipboard. Do not upload or log the value for diagnostics.
## Checks
With non-sensitive sample strings, exercise success, denied access, and an empty clipboard. Assert the success indicator appears only after the copy promise resolves. Test real target browsers and embedding contexts; this checklist is not a test report.
Sources: https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/readText and https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/writeText
