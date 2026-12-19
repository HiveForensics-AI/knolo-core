---
name: touch-targets-overlay
description: Transparent overlay controls with large touch targets that never cover the play field.
---

# touch-targets-overlay

Small canvas-drawn buttons miss taps on phones, and opaque HUD panels hide
the game. Controls belong in a transparent overlay layer.

## Rule

- Minimum touch target 48x48 CSS pixels; expand the hit area beyond the
  visible glyph (padding counts, the icon need not grow).
- Use DOM buttons positioned over the canvas, or a hit-test list checked
  before game input, so UI taps never fall through to gameplay.
- Prevent scroll and double-tap zoom on the play surface:
  `touch-action: none` on the canvas, `user-select: none` on controls.
- Keep the HUD minimal: score and pause only; move settings and help into
  the menu state.

```css
#game { touch-action: none; }
.overlay-btn { min-width:48px; min-height:48px; background:transparent; }
```

## Check

Tap every control at its corners on a narrow viewport; each must activate
once, and taps between controls must reach the game, not scroll the page.

## Failure signature

Players report buttons that need several taps, or the page scrolling
mid-game. The hit area is the drawn pixels, or touch-action is unset.
