---
name: ffmpeg-abr-ladder-and-keyframe-alignment
description: Prevent HLS playback stalls on bitrate switches by aligning IDR keyframes across all FFmpeg ABR renditions with -sc_threshold 0 and VBV caps.
---
# FFmpeg HLS ABR Ladders & Keyframe Alignment

## Adaptive Streaming Invariants
- Force identical closed-GOP keyframe intervals across every `ffmpeg` ABR rendition (`-g 48 -keyint_min 48 -sc_threshold 0` for 24fps at 2s segments, or `-force_key_frames "expr:gte(t,n_forced*2)"`) so players switch seamlessly between 1080p, 720p, and 480p without stalls.
- Pair `-crf` with `-maxrate` and `-bufsize` (constrained VBV) so high-motion scenes do not spike above a variant's declared `#EXT-X-STREAM-INF:BANDWIDTH`.
- Output `-pix_fmt yuv420p` and `-movflags +faststart` for MP4 progressive fallbacks to guarantee universal mobile/Safari playback.
