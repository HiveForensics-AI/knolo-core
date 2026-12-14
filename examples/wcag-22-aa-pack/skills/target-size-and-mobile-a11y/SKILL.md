---
name: target-size-and-mobile-a11y
description: Enforce WCAG 2.2 AA 24x24 CSS px target size, single-pointer dragging alternatives, label-in-name, orientation, and reduced motion.
---

# target-size-and-mobile-a11y

Touch, switch, voice-control, and vestibular-sensitive users frequently fail on
dense icon toolbars, drag-only widgets, mismatched `aria-label` strings, and
uncontrolled motion. WCAG 2.2 AA sets explicit geometric and input rules.

## Criteria and Thresholds

- **SC 2.5.8 Target Size (Minimum) (AA, WCAG 2.2)**:
  - Every pointer target is at least **`24 × 24 CSS px`** (aim for `44 × 44 CSS px`
    on primary touch controls for AAA SC 2.5.5 comfort).
  - **Spacing exception**: A target smaller than `24 × 24 CSS px` passes only if
    a `24px`-diameter circle centered on its bounding box does not intersect any
    other target or any other undersized target's `24px` circle (e.g., `16px`
    buttons with at least `8px` gap yield `24px` center-to-center spacing).
  - Inline links inside running prose, unmodified browser defaults, and pages
    providing an equivalent `>= 24 × 24` control are exempt.
- **SC 2.5.7 Dragging Movements (AA, WCAG 2.2)**:
  - Any action driven by dragging (Kanban reordering, range sliders, map panning,
    split-pane resizing, file dropzones) must also work with a **single pointer
    without dragging** (click/tap buttons, menu actions, click-on-track, or file
    picker button), unless dragging is essential.
- **SC 2.5.3 Label in Name (A)**:
  - Whenever a control has a visible text label, its accessible name
    (`aria-label`, `aria-labelledby`, or text content) must contain that exact
    visible text verbatim, preferably at the beginning.
- **SC 1.3.4 Orientation (AA)**:
  - Do not restrict display or operation to a single orientation (portrait or
    landscape) unless a specific orientation is essential.
- **Motion Safety (`prefers-reduced-motion`, SC 2.2.2, SC 2.3.1)**:
  - Honor `prefers-reduced-motion: reduce`, provide pause/stop/hide controls for
    auto-updating or moving content lasting over `5` seconds (SC 2.2.2), and
    never exceed `3` flashes per second (SC 2.3.1).

## Rules

1. Expand icon-button hit areas to at least `24 × 24 CSS px` (or `44 × 44` on
   coarse pointers) without shrinking the visible icon:

```css
.icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  min-height: 24px;
  padding: 4px;
}

@media (pointer: coarse) {
  .icon-button {
    min-width: 44px;
    min-height: 44px;
  }
}
```

2. Pair every drag interaction with single-pointer controls (SC 2.5.7):
   - Sortable lists/cards: provide "Move up" / "Move down" (or destination
     column menu) buttons alongside drag handles.
   - File dropzones: always include a clickable `<button>` / `<input type="file">`.
   - Sliders: support clicking directly on the track and optional `-` / `+`
     stepper buttons.
3. Keep visible labels inside `aria-label` verbatim (SC 2.5.3):

```html
<!-- Correct: voice command "Click Save" matches the start of the accessible name -->
<button type="button" aria-label="Save draft invoice">Save</button>

<!-- Broken: visible label "Save" is absent from the accessible name -->
<!-- <button type="button" aria-label="Persist draft invoice">Save</button> -->
```

4. Respect `prefers-reduced-motion: reduce` globally so transitions, parallax,
   and smooth scrolling yield to user OS preferences:

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

## Anti-patterns

- Dense `16 × 16px` toolbar icons placed `2px` apart (fails SC 2.5.8 target size
  and spacing exception).
- Drag-only Kanban cards or column resizers with no click/tap alternative
  (fails SC 2.5.7).
- `<button aria-label="Close modal">Dismiss</button>` (fails SC 2.5.3 because
  `"Dismiss"` is not in `"Close modal"`).
- `screen.orientation.lock('portrait')` or CSS overlays displaying "Please
  rotate your device" on ordinary forms/dashboards (fails SC 1.3.4).

## Verify

```bash
# Find potential orientation locks or drag-only widgets
rg -n "orientation\.lock|draggable=[\"']true[\"']" src/

# Confirm reduced-motion media query exists in stylesheets
rg -n "prefers-reduced-motion" src/
```

In browser tests, inspect bounding boxes of visible interactive controls outside
inline prose to confirm `rect.width >= 24 && rect.height >= 24` (or center-to-center
spacing `>= 24px` from every adjacent target), and compare each button's
visible `innerText` against its computed accessible name for SC 2.5.3 compliance.
