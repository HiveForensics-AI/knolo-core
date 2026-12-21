---
name: serial-protocol-hardening
description: Harden framed UART inference protocols on microcontrollers against missing values, spikes, partial frames, and timing distortion.
---

# Serial Protocol Hardening for Edge Inference

Microcontroller inference harnesses communicate over 115200 8N1 UART using
line-delimited requests and fixed binary payloads. Small framing or input
hygiene bugs cause silent hangs, NaN propagation, or distorted latency numbers.

## Input Hygiene

1. Use fixed-size static line buffers and ignore `\r` so both LF and CRLF
   hosts behave identically. Drop characters past `sizeof(buf) - 1` rather than
   writing out of bounds.
2. Treat empty CSV fields and case-insensitive `nan` tokens as `NAN`, then
   replace missing inputs inside `predict_growth()` with training-fit medians.
3. Clamp every physical sensor input to realistic sensor bounds before feature
   engineering so occasional hardware spikes or disconnected zero readings do
   not explode polynomial terms (such as `week * week` or ratios).
4. Validate exact field count on text lines and exact byte count returned by
   `Serial.readBytes()` on binary image frames. Emit an `ERR,...` line on
   mismatch instead of running inference on stale buffer contents.

## Timing Rules

Measure `latency_us` with `micros()` strictly around preprocessing and model
inference:

- Exclude serial reception time (a 27,648-byte RGB image takes ~2.4 seconds at
  115200 baud).
- Exclude `atof()` parsing, CSV tokenization, and `Serial.printf()` output
  formatting.
- Always emit the same output unit precision and label spelling defined by the
  host scorer. Never emit unexpected debug text without the agreed comment
  prefix (`#`).
