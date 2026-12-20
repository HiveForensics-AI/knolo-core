---
name: paste-events
description: Handle user-initiated paste events in editable browser interfaces.
---
# Paste events in editors
A paste event follows a user-initiated paste action. In an editable target, the default action inserts clipboard data at the cursor. The event bubbles, is cancelable, and is composed.
The event's clipboardData is a DataTransfer. Read the desired type with getData during the handler. If accepting the default behavior is sufficient, do not cancel it.
To transform data, call preventDefault and insert a validated replacement yourself. Do not both insert manually and leave default insertion enabled, or content may appear twice.
A synthetic paste event does not itself alter the document. Test native insertion with a real user paste in target browsers. Treat event data as untrusted.
## Checks
Try normal and transformed paste into editable and noneditable targets. Verify single insertion, selection, and validation using disposable samples. These are suggested checks, not observed results.
Sources: https://developer.mozilla.org/en-US/docs/Web/API/Element/paste_event and https://developer.mozilla.org/en-US/docs/Web/API/ClipboardEvent
