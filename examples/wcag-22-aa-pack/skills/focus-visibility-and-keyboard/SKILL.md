---
name: focus-visibility-and-keyboard
description: Enforce WCAG 2.2 AA focus visibility, unobscured focus, full keyboard operability, and safe modal focus restoration.
---

# focus-visibility-and-keyboard

Keyboard and low-vision users rely on a continuously visible, unobstructed focus
indicator and predictable Tab order. Removing outlines or layering sticky bars
over focused controls breaks WCAG 2.2 AA before any assistive technology runs.

## Criteria

- **SC 2.4.7 Focus Visible (AA)**: Every keyboard-operable control shows a clear
  visual focus indicator. Pair with **SC 1.4.11** (>= `3:1` contrast against
  adjacent background colors; use at least a `2px solid` indicator with
  `outline-offset: 2px`).
- **SC 2.4.11 Focus Not Obscured (Minimum) (AA, WCAG 2.2)**: When a component
  receives keyboard focus, it must not be entirely hidden by author-created
  sticky headers, fixed footers, cookie banners, or floating chat widgets.
- **SC 2.1.1 Keyboard (A)**: All functionality is operable via keyboard without
  requiring specific keystroke timing.
- **SC 2.1.2 No Keyboard Trap (A)**: Focus can always leave any component using
  standard keys (`Tab`, `Shift+Tab`, `Escape`, or arrow keys).

## Rules

1. Never suppress focus rings globally with `*:focus { outline: none; }` or
   `outline: 0`. Use `:focus-visible` to avoid mouse-click rings while keeping
   keyboard and programmatic indicators intact:

```css
:where(a, button, input, select, textarea, [tabindex]):focus-visible {
  outline: 2px solid #1d4ed8;
  outline-offset: 2px;
}

/* Preserve orientation on programmatic focus targets such as skip targets */
main[tabindex='-1']:focus {
  outline: 2px solid #1d4ed8;
  outline-offset: 4px;
}
```

2. Reserve scroll space for sticky or fixed toolbars so focused elements stay
   visible when scrolled into view (SC 2.4.11):

```css
:root {
  scroll-padding-top: 5rem; /* >= sticky header height */
  scroll-padding-bottom: 4.5rem; /* >= fixed footer or banner height */
}
```

3. Use native interactive HTML (`<button type="button">`, `<a href="...">`,
   `<input>`) instead of clickable `<div>` or `<span>` elements. When a custom
   widget is unavoidable, set `tabindex="0"`, the WAI-ARIA `role`, and handlers
   for both `Enter` and `Space`.
4. Avoid positive `tabindex` (`tabindex="1"`, `tabindex="2"`); align visual
   layout with DOM order so `Tab` order matches reading order.
5. In modal dialogs, constrain `Tab` / `Shift+Tab` within the modal, support
   `Escape` to dismiss, capture `const trigger = document.activeElement` before
   opening, and restore `trigger.focus()` on close (or focus a logical fallback
   container if the trigger was unmounted).

## Anti-patterns

- `outline: none` replaced only by a subtle `1.2:1` box-shadow or color shift.
- Fixed cookie/consent or floating support widgets that cover focused buttons
  near the bottom of the viewport with no `scroll-padding-bottom` or dismiss
  action.
- `<div onclick="submit()">Save</div>` unreachable by `Tab` and missing `Enter`
  / `Space` activation.
- Modal focus trap with no `Escape` handler or closing button, creating a
  SC 2.1.2 keyboard trap.

## Verify

```bash
# Flag bare outline removal in stylesheets
rg -n "outline\s*:\s*(0|none)\b" src/

# Flag positive tabindex values
rg -n 'tabindex=["'\''][1-9]' src/
```

In end-to-end browser tests, tab through every interactive control and verify
that `document.activeElement` is neither obscured (at least one sample point
`(x, y)` inside its `getBoundingClientRect()` within the viewport yields a
topmost `hit = document.elementFromPoint(x, y)` where
`activeElement.contains(hit) || hit.contains(activeElement)`) nor stuck in a
non-modal loop.
