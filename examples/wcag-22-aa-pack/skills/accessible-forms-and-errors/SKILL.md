---
name: accessible-forms-and-errors
description: Build WCAG 2.2 AA forms with programmatic labels, linked error suggestions, redundant-entry avoidance, and accessible authentication.
---

# accessible-forms-and-errors

Forms are the highest-friction flow for screen-reader, cognitive, and
password-manager users. WCAG 2.2 adds Redundant Entry (SC 3.3.7) and Accessible
Authentication (SC 3.3.8) alongside label and error-handling criteria.

## Criteria

- **SC 3.3.2 Labels or Instructions (A)** & **SC 1.3.1 Info and Relationships (A)**:
  Every input has a visible, programmatically associated `<label for="...">`
  (or wrapping `<label>`). Group related radios/checkboxes in
  `<fieldset><legend>...</legend></fieldset>`.
- **SC 3.3.1 Error Identification (A)** & **SC 3.3.3 Error Suggestion (AA)**:
  Describe errors in text (never color alone — SC 1.4.1), mark invalid controls
  with `aria-invalid="true"`, and suggest how to fix the error when known.
- **SC 1.3.5 Identify Input Purpose (AA)**: Apply standard HTML `autocomplete`
  tokens to personal data fields (`name`, `email`, `tel`, `street-address`,
  `postal-code`, `username`, `current-password`, `new-password`,
  `one-time-code`).
- **SC 3.3.7 Redundant Entry (A, WCAG 2.2)**: Information already entered by or
  provided to the user in the same multi-step process must be auto-populated or
  selectable (for example, "Same as shipping address"), unless re-entry is
  essential (such as confirming a new password or invalidated data).
- **SC 3.3.8 Accessible Authentication (Minimum) (AA, WCAG 2.2)**: Do not
  require a cognitive function test (memorizing passwords, transcribing text
  CAPTCHAs, solving puzzles) to log in unless a mechanism or alternative is
  available (password manager autofill, copy/paste, WebAuthn/passkeys, magic
  link, or OAuth/SSO).

## Rules

1. Pair every control with `<label for>`, optional format hints, and linked
   error messages via `aria-describedby` (keep hint and error IDs space-separated
   so errors never erase format hints):

```html
<label for="billing-email">Billing email (required)</label>
<p id="billing-email-hint">Receipts are sent to this address.</p>
<input
  id="billing-email"
  name="email"
  type="email"
  autocomplete="email"
  required
  aria-invalid="true"
  aria-describedby="billing-email-hint billing-email-error"
/>
<p id="billing-email-error" class="error">
  Enter an email address with an @ symbol and domain, such as alex@example.com.
</p>
```

2. Set `aria-invalid="true"` only *after* validation fails (never on initial
   blank load). On failed submit, focus either a top error summary
   (`<div tabindex="-1" role="alert">` listing links to each invalid field) or
   the first invalid control.
3. Preserve user data across multi-step wizards (SC 3.3.7) in form state so
   returning to a prior step or moving from shipping to billing never forces
   retyping previously submitted values.
4. Keep authentication copy/paste and autofill working (SC 3.3.8):
   - NEVER call `event.preventDefault()` on `paste` in password, email, or
     one-time-code inputs.
   - Use standard `type="password"` with `autocomplete="current-password"` (or
     `autocomplete="one-time-code"` for 2FA) so password managers fill cleanly.
   - Provide at least one non-cognitive path (passkey/WebAuthn, email link, or
     password-manager-compatible form) and avoid character-transcription
     CAPTCHAs without an accessible alternative.

## Anti-patterns

- Using `placeholder="Email"` without a `<label>` (disappears on input and fails
  SC 3.3.2 / SC 4.1.2).
- Generic error text (`"Invalid input"`) or red border styling alone without
  text and `aria-describedby`.
- Blocking paste on confirmation or OTP fields (`onPaste={(e) => e.preventDefault()}`)
  or setting `autocomplete="off"` on login credentials (direct SC 3.3.8 failure).
- Multi-step checkout clearing entered fields on validation error or asking for
  the same address twice with no auto-fill or checkbox option (SC 3.3.7 failure).

## Verify

```bash
# Detect paste blockers on inputs (SC 3.3.8 failure)
rg -n "onpaste|onPaste|addEventListener\(['\"]paste" src/

# Detect autocomplete disabled on password or auth inputs
rg -n 'autocomplete=["'\'']off["'\'']' src/
```

In integration tests, submit an empty form and assert:
- Invalid controls receive `aria-invalid="true"` and an `aria-describedby`
  target containing concrete correction guidance.
- Pasting into password and OTP fields succeeds without interception.
- Stepping backward and forward in multi-step forms retains previously entered
  values.
