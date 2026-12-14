---
name: aria-dialogs-and-live-regions
description: Implement WAI-ARIA APG modal dialogs, inert backgrounds, polite and assertive live regions, and native-first HTML semantics.
---

# aria-dialogs-and-live-regions

ARIA does not add keyboard behavior; misused ARIA hides controls from screen
readers or causes announcements to drop silently. Follow native HTML first,
WAI-ARIA Authoring Practices Guide (APG) dialog rules, and SC 4.1.3 live-region
patterns.

## Criteria

- **SC 4.1.2 Name, Role, Value (A)**: Custom components expose accurate
  programmatic role, accessible name, and dynamic states.
- **SC 4.1.3 Status Messages (AA)**: Status updates (search counts, save
  confirmations, inline error summaries) are announced by assistive technologies
  without stealing keyboard focus.

## Rules

1. **First Rule of ARIA (avoid redundant ARIA on native HTML)**: Prefer native
   HTML elements over ARIA re-implementations, and omit implicit roles:
   - Use `<button type="button">` instead of `<div role="button">` or
     `<button role="button">`.
   - Use `<nav>`, `<main>`, `<header>`, `<a href="...">` without duplicating
     `role="navigation"`, `role="main"`, or `role="link"`.
2. **Modal Dialog pattern (WAI-ARIA APG)**:
   - Prefer native `<dialog>` opened via `dialog.showModal()`, which provides
     top-layer rendering, background inertness, and `Escape` dismissal.
   - For custom modal containers, set `role="dialog"` (or `role="alertdialog"`
     for urgent destructive confirmations), `aria-modal="true"`, and
     `aria-labelledby` pointing to the visible dialog title (or `aria-label` when
     no visible title exists).
   - Mark background sibling subtrees `inert` while the modal is open so neither
     `Tab` nor screen-reader virtual cursors reach background controls.
   - Move focus inside the dialog on open (first focusable control, or the
     heading/container with `tabindex="-1"` when opening must not scroll past
     leading text or land on a destructive button) and restore focus to the
     invoking trigger on close.

```html
<div id="app" inert>
  <!-- Background content is non-interactive while modal is open -->
</div>

<div
  role="dialog"
  aria-modal="true"
  aria-labelledby="delete-title"
  aria-describedby="delete-desc"
>
  <h2 id="delete-title" tabindex="-1">Delete webhook</h2>
  <p id="delete-desc">Deliveries to this endpoint stop immediately.</p>
  <button type="button">Cancel</button>
  <button type="button">Delete</button>
</div>
```

3. **Live Regions (`aria-live="polite"` vs `"assertive"`)**:
   - Use `role="status"` (`aria-live="polite"` + `aria-atomic="true"`) for
     non-urgent updates: filter result counts, "Changes saved", background sync
     state.
   - Reserve `role="alert"` (`aria-live="assertive"` + `aria-atomic="true"`)
     strictly for urgent errors blocking the user (session expiry, failed form
     submit, network outage).
   - **Pre-mount live regions**: Render an empty `<div role="status" aria-live="polite" aria-atomic="true"></div>` in the initial DOM, then update its `textContent` when state changes. Injecting a brand-new live region node with text already inside is missed by several screen-reader/browser pairs.

## Anti-patterns

- Placing `aria-hidden="true"` on an ancestor of the currently focused element
  (browsers warn and assistive tech loses focus announcements).
- Adding `role="dialog"` without `aria-labelledby` or `aria-label`.
- Pointing `aria-describedby` at a long multi-paragraph terms body (read in full
  on dialog entry).
- Using `aria-live="assertive"` for routine toast notifications, interrupting
  ongoing speech.
- Dynamically mounting `<div role="status">Saved</div>` on click instead of
  updating an existing mounted live region.

## Verify

```bash
# Spot redundant ARIA roles on native interactive elements
rg -n '<button[^>]+role="button"|<a[^>]+role="link"|<nav[^>]+role="navigation"' src/

# Verify every custom dialog has an accessible name
rg -n 'role="(alert)?dialog"' src/
```

In component tests (Playwright / Testing Library), query modals via
`getByRole('dialog', { name: /.../ })`, verify background elements are `inert`
and unreachable, press `Escape` to assert focus returns to the trigger, and
assert status messages appear inside an already-mounted `getByRole('status')` or
`getByRole('alert')`.
