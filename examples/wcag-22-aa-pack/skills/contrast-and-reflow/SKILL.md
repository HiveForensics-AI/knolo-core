---
name: contrast-and-reflow
description: Meet WCAG 2.2 AA text contrast, non-text UI contrast, 320 CSS px reflow, 200% text resize, and text spacing overrides.
---

# contrast-and-reflow

Low-contrast palettes, fixed pixel widths, and rigid container heights break
readability for low-vision and mobile users. WCAG 2.2 AA enforces exact
luminance ratios and viewport/typography resilience thresholds.

## Criteria and Thresholds

- **SC 1.4.3 Contrast (Minimum) (AA)**:
  - Normal text: at least **`4.5:1`** relative luminance contrast ratio.
  - Large text (`>= 24px` / `18pt` regular, or `>= 18.66px` / `14pt` bold
    `font-weight >= 700`): at least **`3:1`**.
  - Placeholders, inline validation errors, and link text must meet these ratios
    (only truly disabled controls and pure decoration are exempt).
- **SC 1.4.11 Non-text Contrast (AA)**:
  - At least **`3:1`** contrast against adjacent colors for UI component visual
    boundaries (text input borders, checkboxes, switches, slider thumbs, focus
    indicators) and meaningful graphical objects (standalone icons, chart bars).
  - Example: `#d1d5db` on `#ffffff` is `1.47:1` and fails; `#767676` on
    `#ffffff` is `4.54:1` and `#949494` is `3.03:1`.
- **SC 1.4.10 Reflow (AA)**:
  - Content reflows at **`320 CSS px`** width (equivalent to `1280px` at `400%`
    browser zoom) without loss of content or horizontal scrolling (only
    inherently two-dimensional layouts such as data tables, maps, and diagrams
    are exempt; wrap tables in a locally scrollable container).
- **SC 1.4.4 Resize Text (AA)**:
  - Text scales up to **`200%`** without assistive technology and without
    clipping, overlap, or lost functionality.
- **SC 1.4.12 Text Spacing (AA)**:
  - No content or functionality is lost when users override:
    - `line-height: 1.5` (1.5x font size)
    - paragraph bottom spacing: `2em` (2x font size)
    - `letter-spacing: 0.12em`
    - `word-spacing: 0.16em`

## Rules

1. Never block browser zoom in HTML `<meta name="viewport">`:

```html
<!-- Correct -->
<meta name="viewport" content="width=device-width, initial-scale=1" />
```

2. Size typography in relative units (`rem`/`em`) and replace fixed container
   heights with `min-height` so text can expand under 200% zoom and SC 1.4.12
   spacing overrides:

```css
.card {
  max-width: 100%;
  min-width: 0;
  min-height: 3rem;
  overflow-wrap: anywhere;
}

.input {
  border: 1px solid #767676; /* 4.54:1 on #ffffff (passes SC 1.4.11 >= 3:1) */
  color: #1f2937; /* 14.68:1 on #ffffff (passes SC 1.4.3 >= 4.5:1) */
  background-color: #ffffff;
}
```

3. On Flex and Grid children, set `min-width: 0` and allow controls/tabs to wrap
   (`flex-wrap: wrap`) instead of forcing `white-space: nowrap` across narrow
   320 CSS px viewports.

## Anti-patterns

- `<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />`.
- Light gray input borders (`#e5e7eb`, `#d1d5db`) on white backgrounds without a
  contrasting fill (`>= 3:1` required by SC 1.4.11).
- Fixed-height buttons or cards (`height: 36px; overflow: hidden;`) that clip
  labels when `line-height: 1.5` and `letter-spacing: 0.12em` are applied.
- Fixed pixel containers (`width: 640px`) causing page-level horizontal scroll
  at `320px` width.

## Verify

```bash
# Catch viewport zoom locks
rg -n "user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b" src/ public/
```

In Playwright or browser CI:
- Resize viewport to `320x256` and assert
  `document.documentElement.scrollWidth <= document.documentElement.clientWidth`.
- Inject the SC 1.4.12 override stylesheet (`line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important;`) and verify no interactive element overflows or clips (`el.scrollHeight <= el.clientHeight + 2` when `overflow: hidden`).
- Run `axe-core` rule `color-contrast` across default, hover, focus, and error
  states.
