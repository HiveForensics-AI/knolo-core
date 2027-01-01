# Deterministic Rules — `csv-financial-qa-guards`

## FIN-DEC-001: Decimal Exact Arithmetic
- Currency parsing and reconciliation use Python `decimal.Decimal` with `ROUND_HALF_UP` at `0.01` precision.
- Never use IEEE-754 `float` for totals, fee checks, or reconciliation deltas.

## FIN-NEG-002: Strict Negative Currency Preservation
- Accepted USD forms: `-79.00`, `-$79.00`, `$-79.00`, `- 79.00`, `\u221279.00`, `($79.00)`, `(79.00)`, `"$1,234.56"`, `+120.00`, empty string `""` (when optional).
- Rejected forms (raise `GuardError`): `"abc"`, `"N/A"`, `"--79"`, `"((50))"`, `"$12.34.56"`, `"1.234,56"`, `"€100.00"`, `"£79.00"`, `"USD 250.00"`.
- Zero magnitude always normalizes to positive `Decimal("0.00")` (never `-0.00`).

## SEC-CWE1236-003: CSV Formula Injection Neutralization (CWE-1236)
- Text columns: prefix `'` when value matches `^[\s\t\r]*[=+\-@]|^[\t\r]`.
- Numeric columns: **never** prefix `'` on valid numeric values (e.g., `-79.00` remains `-79.00` so Excel/QuickBooks parse it as a number).

## CSV-ATOMIC-004: Atomic Batch Validation
- Detect unclosed quotes at EOF and stray quotes inside unquoted fields.
- Reject empty column names, duplicate column names, missing required headers, and rows whose column count differs from the header row.
- Validate every row before returning any output; if any error occurs in a batch, raise `BatchRejectedError` containing all error messages and return **zero** partial rows.

## PRIV-ZEROPII-005: Zero-PII Guard
- Reject headers matching: `ssn`, `social_security`, `tin`, `ein`, `tax_id`, `email`, `phone`, `mobile`, `passport`, `guest_name`, `address`.
- Reject cell values matching SSN pattern `\b\d{3}-\d{2}-\d{4}\b` or email pattern `[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}`.
