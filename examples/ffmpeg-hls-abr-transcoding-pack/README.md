# FFmpeg HLS/DASH Adaptive Bitrate Ladders, Keyframe Alignment & Audio Loudness Knowledge Pack

Production media engineering standards for FFmpeg ABR encoding ladders, aligned GOP keyframes, EBU R128 loudness normalization, and safe subprocess execution.

## Included Skills
- `ffmpeg-abr-ladder-and-keyframe-alignment` - Aligned GOP Keyframes, CRF/VBV Bitrate Caps & HLS Variant Playlists
- `ffmpeg-loudnorm-and-av-sync` - Two-Pass EBU R128 Loudness Normalization & Timestamp Sync
- `ffmpeg-untrusted-input-sandboxing` - Untrusted Media Sandboxing, Protocol Whitelists & Timeout Limits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 847cf77fc79d785ac7c750816c52eab8af9fee874ebcb94bd6cc5de245759a54`)
- Verified `stateRoot`: `sha256-66c66234b9946295ea2424348d11848095d80d7a3d78555b0b910db9a8333328`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ffmpeg-hls-abr-transcoding-pack/build.mjs
node examples/ffmpeg-hls-abr-transcoding-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
