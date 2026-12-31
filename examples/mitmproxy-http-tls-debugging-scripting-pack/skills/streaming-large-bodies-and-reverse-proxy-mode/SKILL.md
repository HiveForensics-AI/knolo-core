---
name: streaming-large-bodies-and-reverse-proxy-mode
description: Enable --set stream_large_bodies for big uploads/downloads and use reverse mode for transparent API inspection.
---
# Large-Body Streaming & Reverse-Proxy Inspection

## Operational Guidance
- Set --set stream_large_bodies=5m when inspecting media or container-registry traffic so mitmproxy streams multi-gigabyte responses directly instead of buffering them in RAM.
- Use mitmproxy --mode reverse:https://api.staging.example.com when debugging clients that ignore HTTP_PROXY environment variables.
