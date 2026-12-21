---
name: esp32-flash-ram-budgets
description: Account accurately for classic ESP32 flash, static DRAM, and startup heap allocations when shipping TinyML firmware.
---

# ESP32 Flash and RAM Budgets

On a classic ESP32 (240 MHz dual-core, ~520 KB SRAM total), static RAM shared
with the Arduino core and FreeRTOS tasks is tightly bounded (~160 KB usable for
globals before linker overflow or boot instability).

## Rules

1. Keep large fixed buffers out of global static storage. Allocate frame buffers
   or tensor arenas once during `models_init()` or `setup()` using `malloc()` or
   `heap_caps_malloc()`, fail loudly if allocation returns `nullptr`, and add the
   exact byte count to your reported startup heap metric.
2. Prefer `static const` weight tables in flash (`PROGMEM` / `.rodata`) instead
   of copying weights to DRAM. On classic ESP32, read-only `static const` arrays
   stay mapped in flash and consume zero extra heap bytes.
3. For rolling image feature extractors on 96x96 RGB frames, replace full-frame
   float buffers (36 KB per channel) with a small stack ring buffer (for example,
   5 rows x 96 floats = 1,920 B) to keep extra heap at 0 B.
4. Track flash separately for model weights versus the Arduino/ESP-IDF runtime.
   If the combined firmware exceeds the default 1.2 MB app partition, switch to
   the `Huge APP` partition scheme in Arduino IDE or an explicit custom
   `partitions.csv` in ESP-IDF.

## Verification Checklist

- Check the `Sketch uses ... bytes` (flash) and `Global variables use ... bytes`
  (static RAM) build lines on every release build.
- Verify startup heap reported over serial (`READY,heap_claimed=<bytes>`) matches
  the sum of `malloc()` calls executed before entering `loop()`.
- Never allocate inside the per-sample inference hot path (`predict_*()`).
