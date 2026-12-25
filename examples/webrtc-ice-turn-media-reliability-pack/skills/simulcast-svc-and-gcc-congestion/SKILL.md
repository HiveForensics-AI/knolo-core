---
name: simulcast-svc-and-gcc-congestion
description: Tune multi-layer simulcast encodings, Transport-Wide Congestion Control, and SFU down-switching.
---
# Simulcast Layer Selection, TWCC & GCC Bandwidth Estimation

## Adaptive Bitrate & SFU Forwarding
- Configure three simulcast spatial layers (e.g. 180p/360p/720p) with explicit `maxBitrate` and `scaleResolutionDownBy` so SFUs can drop receivers smoothly during last-mile congestion.
- Monitor `getStats()` for `remote-inbound-rtp.packetsLost`, `jitterBufferDelay`, `nackCount`, and `pliCount`; rising PLI bursts indicate keyframe storms that starve audio.
- Prioritize audio packets with DSCP markings and Opus FEC/DTX enabled so speech stays intelligible when video bandwidth drops below 200 kbps.
