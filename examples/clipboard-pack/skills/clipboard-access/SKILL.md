---
name: clipboard-access
description: Diagnose permission and activation failures in browser clipboard operations.
---
# Clipboard access and browser differences
The asynchronous Clipboard API is available in secure contexts. Start from an explicit user action and handle denied access; do not poll the system clipboard or treat rejection as empty content.
- If navigator.clipboard is unavailable, check the context and feature support. For an embedded document, check the host's clipboard-read and clipboard-write Permissions Policy as well.
- Browsers differ: Chromium uses clipboard permissions and may prompt; Firefox and Safari use transient activation and may show a one-off Paste menu for reads. Do not assume a permission grant or prompt in every browser.
- Keep the action close to the gesture, preserve a manual paste option, and report denial without claiming success. Never log clipboard contents as diagnostic data.
## Checks
Try an allowed and denied operation, an inactive page, and an embedded frame in each supported browser. Record outcomes without recording the clipboard data. These are test suggestions, not observed results.
Source: https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API\#security_considerations
