---
name: ffmpeg-loudnorm-and-av-sync
description: Normalize audio consistently to -14/-16 LUFS and prevent A/V drift on variable-frame-rate inputs using FFmpeg two-pass loudnorm and -fps_mode.
---
# Audio Loudness & Variable-Frame-Rate Sync Hygiene

## Audio & Timing Controls
- Use two-pass `loudnorm` (`I=-16:TP=-1.5:LRA=11` for web/mobile) by measuring input stats in pass 1 and applying linear normalization in pass 2 (`linear=true`), avoiding dynamic pumping artifacts.
- Normalize phone-recorded variable-frame-rate (VFR) inputs to constant frame rate (`-fps_mode cfr -r 30`) with `-af aresample=async=1:first_pts=0` to prevent progressive audio/video drift.
- Probe inputs first with `ffprobe -v error -show_streams -show_format -of json` to handle missing audio streams gracefully.
