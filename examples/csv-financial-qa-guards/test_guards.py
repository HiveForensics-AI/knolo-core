"""Automated unit tests for csv-financial-qa-guards (Apache-2.0, stdlib unittest)."""
import csv
import io
import unittest
from decimal import Decimal

from guards import (
    BatchRejectedError,
    GuardError,
    export_safe_csv,
    format_csv_cell,
    parse_money_strict,
    reconcile_row,
    sanitize_csv_text,
    validate_and_parse_csv_atomic,
)


class TestMoneyAndDecimals(unittest.TestCase):
    def test_valid_positive_and_negative_formats(self):
        self.assertEqual(parse_money_strict("-79.00"), Decimal("-79.00"))
        self.assertEqual(parse_money_strict("-$79.00"), Decimal("-79.00"))
        self.assertEqual(parse_money_strict("$-79.00"), Decimal("-79.00"))
        self.assertEqual(parse_money_strict("- 79.00"), Decimal("-79.00"))
        self.assertEqual(parse_money_strict("\u221279.00"), Decimal("-79.00"))
        self.assertEqual(parse_money_strict("($79.00)"), Decimal("-79.00"))
        self.assertEqual(parse_money_strict("(79.00)"), Decimal("-79.00"))
        self.assertEqual(parse_money_strict('"$1,234.56"'), Decimal("1234.56"))
        self.assertEqual(parse_money_strict("+120.00"), Decimal("120.00"))
        self.assertEqual(parse_money_strict("($0.00)"), Decimal("0.00"))
        self.assertEqual(parse_money_strict("", allow_empty=True), Decimal("0.00"))

    def test_decimal_precision_no_float_drift(self):
        a = parse_money_strict("0.10")
        b = parse_money_strict("0.20")
        self.assertEqual(a + b, Decimal("0.30"))
        self.assertEqual(parse_money_strict("1.005"), Decimal("1.01"))  # ROUND_HALF_UP

    def test_invalid_inputs_rejected(self):
        bad = ["abc", "N/A", "--79", "((50))", "$12.34.56", "1.234,56", "€100.00", "£79.00", "USD 250.00", ""]
        for val in bad:
            with self.subTest(val=val):
                with self.assertRaises(GuardError):
                    parse_money_strict(val, allow_empty=False)


class TestCWE1236FormulaInjection(unittest.TestCase):
    def test_text_formulas_neutralized(self):
        payloads = [
            "=CMD|' /C calc'!A0",
            "+1+1",
            "-2+3",
            "@SUM(1,2)",
            "\t=HYPERLINK(\"http://example.com\")",
            "\r+1",
            "  =1+1",
        ]
        for p in payloads:
            with self.subTest(p=p):
                self.assertEqual(sanitize_csv_text(p), "'" + p)

    def test_clean_text_and_negative_numbers_preserved(self):
        self.assertEqual(sanitize_csv_text("Normal Vendor LLC"), "Normal Vendor LLC")
        self.assertEqual(format_csv_cell(Decimal("-79.00"), is_numeric=True), "-79.00")
        self.assertEqual(format_csv_cell("-79.00", is_numeric=True), "-79.00")

    def test_export_safe_csv_roundtrip(self):
        rows = [{"id": "=EVIL()", "gross": Decimal("-79.00"), "note": "\t+1"}]
        out = export_safe_csv(rows, ["id", "gross", "note"], {"gross"})
        parsed = list(csv.reader(io.StringIO(out)))
        self.assertEqual(parsed[1], ["'=EVIL()", "-79.00", "'\t+1"])


class TestAtomicCSVAndZeroPII(unittest.TestCase):
    def test_valid_batch_with_bom_and_crlf(self):
        raw = "\ufeffid,type,gross,fee,net\r\ntx1,charge,\"$100.00\",3.20,96.80\r\ntx2,refund,($79.00),0.00,-79.00\r\n"
        rows = validate_and_parse_csv_atomic(
            raw,
            required_headers=["id", "gross", "fee", "net"],
            numeric_headers=["gross", "fee", "net"],
        )
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[1]["gross"], Decimal("-79.00"))
        self.assertTrue(reconcile_row(rows[0]["gross"], rows[0]["fee"], rows[0]["net"])["matched"])

    def test_mixed_good_and_bad_batch_rejected_atomically(self):
        raw = "id,gross,fee,net\ntx1,100.00,3.00,97.00\ntx2,bad_num,0.00,0.00\n"
        with self.assertRaises(BatchRejectedError) as ctx:
            validate_and_parse_csv_atomic(
                raw,
                required_headers=["id", "gross", "fee", "net"],
                numeric_headers=["gross", "fee", "net"],
            )
        self.assertTrue(any("Row 3" in e and "gross" in e for e in ctx.exception.errors))

    def test_structural_malformations_rejected(self):
        malformed = [
            ("unclosed_quote", 'id,gross\n"tx1,100.00'),
            ("stray_quote", 'id,gross\ntx"1,100.00'),
            ("empty_header", "id,,gross\n1,2,3"),
            ("duplicate_header", "id,id,gross\n1,2,3"),
            ("missing_required", "foo,bar\n1,2"),
            ("missing_col", "id,gross,fee\ntx1,100.00"),
            ("extra_col", "id,gross\ntx1,100.00,extra"),
            ("semicolon_delim", "id;gross\ntx1;100.00"),
            ("tsv_delim", "id\tgross\ntx1\t100.00"),
            ("header_only", "id,gross\n"),
        ]
        for label, csv_txt in malformed:
            with self.subTest(label=label):
                with self.assertRaises(BatchRejectedError):
                    validate_and_parse_csv_atomic(
                        csv_txt,
                        required_headers=["id", "gross"],
                        numeric_headers=["gross"],
                    )

    def test_zero_pii_guard(self):
        for pii_csv in [
            "id,ssn,gross\n1,none,10.00",
            "id,email,gross\n1,none,10.00",
            "id,note,gross\n1,123-45-6789,10.00",
            "id,note,gross\n1,user@example.com,10.00",
        ]:
            with self.subTest(pii_csv=pii_csv):
                with self.assertRaises(BatchRejectedError):
                    validate_and_parse_csv_atomic(
                        pii_csv,
                        required_headers=["id", "gross"],
                        numeric_headers=["gross"],
                    )


class TestReconciliation(unittest.TestCase):
    def test_exact_and_mismatch(self):
        ok = reconcile_row(Decimal("100.00"), Decimal("3.20"), Decimal("96.80"))
        self.assertTrue(ok["matched"])
        self.assertEqual(ok["delta"], Decimal("0.00"))
        bad = reconcile_row(Decimal("100.00"), Decimal("3.20"), Decimal("95.00"))
        self.assertFalse(bad["matched"])
        self.assertEqual(bad["delta"], Decimal("-1.80"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
