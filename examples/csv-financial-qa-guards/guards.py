"""Deterministic Financial CSV QA Guards (Apache-2.0, Python stdlib only, Zero-PII)."""
from __future__ import annotations

import csv
import io
import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Iterable

QUANT_CENT = Decimal("0.01")

_NUM_MAG = r"(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)"
_PAREN_RE = re.compile(rf"^\$?\s*({_NUM_MAG})$")
_STD_RE = re.compile(rf"^(?:([+-])\s*\$?\s*|\$\s*([+-])?\s*)?({_NUM_MAG})$")
_FORMULA_RE = re.compile(r"^[\s\t\r]*[=+\-@]|^[\t\r]")
_PII_HEADER_RE = re.compile(
    r"\b(ssn|social.?security|tin|ein|tax.?id|email|phone|mobile|passport|guest_?name|address)\b",
    re.IGNORECASE,
)
_SSN_VALUE_RE = re.compile(r"\b\d{3}-\d{2}-\d{4}\b")
_EMAIL_VALUE_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


class GuardError(ValueError):
    """Raised when a single field violates a deterministic financial guard."""


class BatchRejectedError(ValueError):
    """Raised when atomic CSV batch validation fails (zero partial rows returned)."""

    def __init__(self, errors: list[str]):
        self.errors = list(errors)
        super().__init__("Atomic batch rejected:\n" + "\n".join(self.errors))


def parse_money_strict(raw: object, *, allow_empty: bool = False) -> Decimal:
    """Parse USD currency strings into cent-exact Decimal (ROUND_HALF_UP).

    Preserves negative values including ASCII '-', Unicode minus U+2212, and
    single outer accounting parentheses '($79.00)' / '(79.00)'.
    Never silently coerces invalid/partial/non-USD strings to 0.
    """
    if raw is None:
        if allow_empty:
            return Decimal("0.00")
        raise GuardError("Empty currency value is not permitted.")

    s = str(raw).strip()
    while len(s) >= 2 and s.startswith('"') and s.endswith('"'):
        s = s[1:-1].strip()

    if s == "":
        if allow_empty:
            return Decimal("0.00")
        raise GuardError("Empty currency value is not permitted.")

    s = s.replace("\u2212", "-")

    sign = ""
    num_part = ""
    if s.startswith("(") and s.endswith(")"):
        inner = s[1:-1].strip()
        m = _PAREN_RE.match(inner)
        if not m:
            raise GuardError(f"Invalid accounting-parentheses amount: {raw!r}")
        sign = "-"
        num_part = m.group(1)
    else:
        m = _STD_RE.match(s)
        if not m:
            raise GuardError(f"Invalid USD currency amount: {raw!r}")
        sign = m.group(1) or m.group(2) or ""
        num_part = m.group(3)

    cleaned = num_part.replace(",", "")
    try:
        dec = Decimal(cleaned)
    except InvalidOperation as exc:
        raise GuardError(f"Invalid decimal amount: {raw!r}") from exc

    if sign == "-":
        dec = -dec
    q = dec.quantize(QUANT_CENT, rounding=ROUND_HALF_UP)
    return Decimal("0.00") if q == 0 else q


def sanitize_csv_text(val: object) -> str:
    """Neutralize CWE-1236 spreadsheet formula injection on text columns."""
    s = "" if val is None else str(val)
    return ("'" + s) if _FORMULA_RE.search(s) else s


def format_csv_cell(val: object, *, is_numeric: bool = False) -> str:
    """Format a CSV export cell, preserving negative numbers in numeric columns."""
    if is_numeric:
        if isinstance(val, Decimal):
            q = val.quantize(QUANT_CENT, rounding=ROUND_HALF_UP)
            return str(Decimal("0.00") if q == 0 else q)
        return str(parse_money_strict(val, allow_empty=False))
    return sanitize_csv_text(val)


def check_pii_forbidden(headers: Iterable[str], rows: Iterable[dict[str, str]]) -> list[str]:
    """Return list of privacy-guard violations for forbidden PII headers/values."""
    errors: list[str] = []
    for h in headers:
        if _PII_HEADER_RE.search(h):
            errors.append(f"Privacy guard: forbidden PII/tax-ID header {h!r}.")
    for idx, row in enumerate(rows, start=2):
        for col, val in row.items():
            txt = "" if val is None else str(val)
            if _SSN_VALUE_RE.search(txt):
                errors.append(f"Row {idx}: privacy guard blocked possible SSN pattern in {col!r}.")
            if _EMAIL_VALUE_RE.search(txt):
                errors.append(f"Row {idx}: privacy guard blocked email pattern in {col!r}.")
    return errors


def _parse_csv_lines_strict(csv_text: str) -> list[list[str]]:
    """Strict RFC 4180 comma-delimited parser rejecting unclosed and stray quotes."""
    lines: list[list[str]] = []
    cur: list[str] = []
    row: list[str] = []
    in_quotes = False
    i = 0
    n = len(csv_text)

    while i < n:
        ch = csv_text[i]
        nxt = csv_text[i + 1] if i + 1 < n else ""
        if in_quotes:
            if ch == '"' and nxt == '"':
                cur.append('"')
                i += 2
                continue
            if ch == '"':
                in_quotes = False
            else:
                cur.append(ch)
        else:
            if ch == '"':
                if "".join(cur).strip() != "":
                    raise GuardError("CSV parse error: stray quote in unquoted field.")
                in_quotes = True
            elif ch == ",":
                row.append("".join(cur).strip())
                cur = []
            elif ch in ("\n", "\r"):
                if ch == "\r" and nxt == "\n":
                    i += 1
                row.append("".join(cur).strip())
                if any(c != "" for c in row):
                    lines.append(row)
                row = []
                cur = []
            else:
                cur.append(ch)
        i += 1

    if in_quotes:
        raise GuardError("CSV parse error: unclosed quote detected at end of file.")
    if cur or row:
        row.append("".join(cur).strip())
        if any(c != "" for c in row):
            lines.append(row)
    return lines


def validate_and_parse_csv_atomic(
    csv_text: str,
    *,
    required_headers: Iterable[str],
    numeric_headers: Iterable[str],
    optional_numeric_headers: Iterable[str] = (),
) -> list[dict[str, object]]:
    """Validate and parse a full CSV batch atomically.

    If ANY row or header fails validation, raises BatchRejectedError with all
    findings and never returns partial data.
    """
    errors: list[str] = []
    try:
        lines = _parse_csv_lines_strict(csv_text)
    except GuardError as exc:
        raise BatchRejectedError([str(exc)]) from exc

    if len(lines) < 2:
        raise BatchRejectedError(["CSV must contain a header row and at least one data row."])

    headers = [h.lstrip("\ufeff").strip().lower() for h in lines[0]]
    if any(h == "" for h in headers):
        errors.append("CSV header contains an empty column name.")
    if len(set(headers)) != len(headers):
        errors.append("CSV header contains duplicate column names.")

    req_set = {h.strip().lower() for h in required_headers}
    missing = sorted(req_set - set(headers))
    if missing:
        errors.append(f"Missing required header(s): {', '.join(missing)}.")

    num_set = {h.strip().lower() for h in numeric_headers}
    opt_num_set = {h.strip().lower() for h in optional_numeric_headers}

    if errors:
        raise BatchRejectedError(errors)

    raw_dicts: list[dict[str, str]] = []
    parsed_rows: list[dict[str, object]] = []
    for idx, cols in enumerate(lines[1:], start=2):
        if len(cols) != len(headers):
            errors.append(f"Row {idx}: expected {len(headers)} columns, got {len(cols)}.")
            continue
        raw_row = dict(zip(headers, cols))
        raw_dicts.append(raw_row)
        out_row: dict[str, object] = {}
        for h, v in raw_row.items():
            if h in num_set:
                try:
                    out_row[h] = parse_money_strict(v, allow_empty=False)
                except GuardError as exc:
                    errors.append(f"Row {idx} [{h}]: {exc}")
            elif h in opt_num_set:
                try:
                    out_row[h] = parse_money_strict(v, allow_empty=True)
                except GuardError as exc:
                    errors.append(f"Row {idx} [{h}]: {exc}")
            else:
                out_row[h] = v
        parsed_rows.append(out_row)

    errors.extend(check_pii_forbidden(headers, raw_dicts))

    if errors:
        raise BatchRejectedError(errors)
    return parsed_rows


def reconcile_row(
    gross: Decimal,
    fee: Decimal,
    net: Decimal,
    *,
    tolerance: Decimal = QUANT_CENT,
) -> dict[str, object]:
    """Check exact Decimal reconciliation: gross - abs(fee) vs net."""
    fee_abs = abs(fee)
    expected_net = (gross - fee_abs).quantize(QUANT_CENT, rounding=ROUND_HALF_UP)
    delta = (net - expected_net).quantize(QUANT_CENT, rounding=ROUND_HALF_UP)
    return {
        "expected_net": expected_net,
        "delta": delta,
        "matched": abs(delta) <= tolerance,
    }


def export_safe_csv(
    rows: Iterable[dict[str, object]],
    headers: list[str],
    numeric_headers: set[str],
) -> str:
    """Export RFC 4180 CSV with CWE-1236 defense on text cells and numeric preservation."""
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\r\n", quoting=csv.QUOTE_ALL)
    writer.writerow(headers)
    for row in rows:
        writer.writerow([
            format_csv_cell(row.get(h, ""), is_numeric=(h in numeric_headers))
            for h in headers
        ])
    return buf.getvalue()
