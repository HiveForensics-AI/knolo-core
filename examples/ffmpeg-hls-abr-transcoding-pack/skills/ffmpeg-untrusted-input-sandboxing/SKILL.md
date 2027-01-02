---
name: ffmpeg-untrusted-input-sandboxing
description: Harden FFmpeg worker pipelines against SSRF, local file read via HLS playlists, and decompression bombs using protocol whitelists and limits.
---
# Safe FFmpeg Execution on Untrusted Uploads

## Security Guardrails
- Always pass `-protocol_whitelist file,pipe` (never allow `http,https,concat,crypto` on untrusted uploads) so malicious `.m3u8` or `.avi` playlist files cannot trigger SSRF or read local `/etc/passwd` paths.
- Cap probe duration, stream count, and frame dimensions (`-analyzeduration`, `-probesize`, wall-clock process timeout, and cgroup memory/CPU limits) to neutralize zip/pixel-bomb media files.
- Invoke `ffmpeg` via `execFile` argument arrays rather than shell string interpolation.
