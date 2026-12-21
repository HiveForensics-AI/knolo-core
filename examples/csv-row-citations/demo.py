"""Build a CSV evidence pack and replay a row citation offline."""

import csv
import hashlib
import io
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
CLI = HERE.parents[1] / "packages/cli/bin/knolo.mjs"
SAMPLE = HERE / "verification"


def records(data):
    """RFC 7111 counts the header as row 1. line_num counts physical lines."""
    reader = csv.reader(io.StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
    header = next(reader, [])
    if not header or any(not key.strip() for key in header) or len(header) != len(set(header)):
        raise ValueError("Missing or duplicate header")
    digest = hashlib.sha256(data).hexdigest()
    last = reader.line_num
    for number, row in enumerate(reader, 2):
        if len(row) != len(header):
            raise ValueError(f"Wrong width at record {number}")
        yield {
            "source": f"loans.csv#row={number}",
            "lines": [last + 1, reader.line_num],
            "sha256": digest,
            "fields": dict(zip(header, row)),
        }
        last = reader.line_num


def build(root, data):
    rows = root / "rows"
    rows.mkdir(parents=True)
    for number, record in enumerate(records(data), 2):
        (rows / f"row-{number}.txt").write_bytes(
            (json.dumps(record, ensure_ascii=False) + "\n").encode()
        )
    result = json.loads(subprocess.check_output(["node", HERE / "mount.mjs", root]))
    image = root / "share/files.v5"
    bundle = root / "query.receipt.json"
    receipt(
        "export", result["receiptId"], "--redact", "--out", bundle,
        "--config", root / "box/knolo-mcp-shared.json",
    )
    return result, image, bundle


def receipt(*args):
    return json.loads(subprocess.check_output(["node", CLI, "receipt", *args]))


class RowCitations(unittest.TestCase):
    def test_invalid_sources(self):
        for data in (b"id,id\n1,2", b"id,\n1,2", b"id,name\n1", b'id\n"open'):
            with self.subTest(data=data), self.assertRaises((ValueError, csv.Error)):
                list(records(data))

    def test_physical_lines(self):
        data = b'\xef\xbb\xbfid,name\r\n001,"one\r\ntwo"\r\n1,other'
        first, second = records(data)
        self.assertEqual(first["lines"], [2, 3])
        self.assertEqual(first["fields"], {"id": "001", "name": "one\r\ntwo"})
        self.assertEqual(second["source"], "loans.csv#row=3")
        self.assertEqual(second["lines"], [4, 4])

    def check_bundle(self, image, bundle, hit):
        checked = receipt("verify", bundle, "--pack", image)
        self.assertTrue(checked["ok"])
        self.assertEqual(checked["integrity"], "record-and-replay")
        self.assertTrue(checked["redactedCaller"])
        self.assertEqual(checked["stateRoot"], hit["stateRoot"])
        saved = json.loads(bundle.read_bytes())["receipt"]
        self.assertEqual(saved["query"], "0042")
        self.assertEqual(
            [obj["objectId"] for obj in saved["returned"]], [hit["objectId"]]
        )
        citation = receipt("cite", bundle, "--pack", image)
        self.assertEqual(
            citation["bundleSha256"], "sha256-" + hashlib.sha256(bundle.read_bytes()).hexdigest()
        )
        self.assertEqual(
            citation["pack"]["byteSha256"], hashlib.sha256(image.read_bytes()).hexdigest()
        )
        return checked["receiptId"]

    def check_snapshot(self, root, data, shelf):
        hit, image, bundle = build(root, data)
        self.assertEqual(self.check_bundle(image, bundle, hit), hit["receiptId"])

        # Check the actual object read from the pinned image, independently
        # of the CLI's bundle check. The receipt alone cannot assert a shelf.
        row = json.loads(hit["content"].partition("\n\n")[2])
        self.assertEqual(row["source"], "loans.csv#row=3")
        self.assertEqual(row["lines"], [4, 5])
        self.assertEqual(row["sha256"], hashlib.sha256(data).hexdigest())
        self.assertEqual(
            row["fields"],
            {"ticket": "0042", "shelf": shelf, "note": 'Ask for "Lin",\nthen collect after 15:00'},
        )
        return hit, image, bundle

    def test_replay_after_shelf_change(self):
        data = (HERE / "loans.csv").read_bytes()
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            hit, image, bundle = self.check_snapshot(root / "first", data, "青松-07")
            self.assertEqual(image.read_bytes(), (SAMPLE / "files.v5").read_bytes())
            self.check_bundle(image, SAMPLE / "query.receipt.json", hit)

            revised = data.replace(b"-07", b"-09", 1)
            _, changed, _ = self.check_snapshot(root / "second", revised, "青松-09")
            old = subprocess.run(
                ["node", CLI, "receipt", "verify", bundle, "--pack", changed],
                capture_output=True,
            )
            self.assertNotEqual(old.returncode, 0)
            self.assertIn(b"pack byte digest mismatch", old.stderr)


if __name__ == "__main__":
    unittest.main()
