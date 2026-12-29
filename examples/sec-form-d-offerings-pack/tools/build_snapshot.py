#!/usr/bin/env python3
"""Reproduce data/form-d-snapshot.csv + data/manifest.json (optional).

Canonical input for the pack build is the committed CSV; this script exists
so anyone can audit how it was made. It downloads the CC0 base compilation
at a pinned Hugging Face revision, then extracts three corporate fields
(industry group, total offering amount, total amount sold) from each
filing's EDGAR primary document.

Privacy: extraction is a whitelist. Related-person names, addresses, and
phone numbers present in Form D XML are never read into the output.
SEC fair access: global rate limit of 5 requests/second.
"""
import csv, gzip, hashlib, io, json, os, re, sys, threading, time
import urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

HF_REVISION = "4f99de23d4ddd0a24b16aff1f59ad8644364345a"
HF_URL = (
    "https://huggingface.co/datasets/wjewell3/recent-sec-form-d-offerings"
    f"/resolve/{HF_REVISION}/data/recent_form_d_offerings.csv.gz"
)
UA = "KnoloFormDPack research@example.com"
FIELDS = {
    "industry_group": r"<industryGroupType>([^<]*)</industryGroupType>",
    "total_offering_amount": r"<totalOfferingAmount>([^<]*)</totalOfferingAmount>",
    "total_amount_sold": r"<totalAmountSold>([^<]*)</totalAmountSold>",
}
COLUMNS = [
    "accession", "cik", "issuer_name", "form", "filed_date",
    "business_state", "incorporation_state", "sic_code", "industry_group",
    "total_offering_amount", "total_amount_sold", "edgar_url",
]

here = os.path.dirname(os.path.abspath(__file__))
data_dir = os.path.join(here, "..", "data")
cache = os.path.join(data_dir, ".edgar-enrichment-cache.jsonl")

rate_lock = threading.Lock()
next_slot = [time.monotonic()]


def throttle():
    with rate_lock:
        now = time.monotonic()
        slot = max(now, next_slot[0])
        next_slot[0] = slot + 1 / 5.0
    if slot > now:
        time.sleep(slot - now)


def fetch(row):
    cik = str(int(row["cik"]))
    acc = row["accession"].replace("-", "")
    url = f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc}/primary_doc.xml"
    rec = {"accession": row["accession"]}
    for attempt in range(3):
        throttle()
        try:
            req = urllib.request.Request(
                url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                raw = resp.read()
                if resp.headers.get("Content-Encoding") == "gzip":
                    raw = gzip.decompress(raw)
            text = raw.decode("utf-8", "replace")
            for key, pat in FIELDS.items():
                m = re.search(pat, text)
                rec[key] = m.group(1).strip() if m else ""
            return rec
        except urllib.error.HTTPError as e:
            rec["error"] = f"HTTP {e.code}"
            if e.code in (403, 429):
                time.sleep(5 * (attempt + 1))
                continue
            return rec
        except Exception as e:  # noqa: BLE001 - record and retry
            rec["error"] = type(e).__name__
            time.sleep(2 * (attempt + 1))
    return rec


def main():
    req = urllib.request.Request(HF_URL, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as resp:
        base_gz = resp.read()
    rows = list(csv.DictReader(
        io.TextIOWrapper(gzip.GzipFile(fileobj=io.BytesIO(base_gz)),
                         encoding="utf-8")))
    print(f"base rows: {len(rows)}", file=sys.stderr)

    enriched = {}
    if os.path.exists(cache):
        for line in open(cache, encoding="utf-8"):
            try:
                rec = json.loads(line)
                if "error" not in rec:
                    enriched[rec["accession"]] = rec
            except json.JSONDecodeError:
                pass
    todo = [r for r in rows if r["accession"] not in enriched]
    print(f"enriching {len(todo)} filings from EDGAR...", file=sys.stderr)
    with open(cache, "a", encoding="utf-8") as fh:
        with ThreadPoolExecutor(max_workers=12) as ex:
            for rec in ex.map(fetch, todo):
                fh.write(json.dumps(rec) + "\n")
                fh.flush()
                if "error" not in rec:
                    enriched[rec["accession"]] = rec
    missing = [r["accession"] for r in rows if r["accession"] not in enriched]
    if missing:
        raise SystemExit(f"{len(missing)} filings failed enrichment; rerun to resume")

    out_rows = []
    for r in rows:
        e = enriched[r["accession"]]
        out_rows.append({
            "accession": r["accession"], "cik": r["cik"],
            "issuer_name": r["issuer_name"], "form": r["form"],
            "filed_date": r["filed_date"],
            "business_state": r["business_state"],
            "incorporation_state": r["incorporation_state"],
            "sic_code": r["sic_code"],
            "industry_group": e["industry_group"],
            "total_offering_amount": e["total_offering_amount"],
            "total_amount_sold": e["total_amount_sold"],
            "edgar_url": r["filing_url"],
        })
    out_rows.sort(key=lambda r: (r["filed_date"], r["accession"]))

    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=COLUMNS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(out_rows)
    csv_bytes = buf.getvalue().encode("utf-8")
    with open(os.path.join(data_dir, "form-d-snapshot.csv"), "wb") as fh:
        fh.write(csv_bytes)
    manifest = {
        "snapshotDate": "2026-12-20",
        "rowCount": len(out_rows),
        "snapshotSha256": hashlib.sha256(csv_bytes).hexdigest(),
        "baseDataset": "wjewell3/recent-sec-form-d-offerings",
        "baseDatasetRevision": HF_REVISION,
        "baseDatasetLicense": "CC0-1.0",
        "enrichment": "EDGAR primary_doc.xml corporate-field whitelist: "
                      "industryGroupType, totalOfferingAmount, totalAmountSold",
        "columns": COLUMNS,
        "privacy": "Issuer-level fields only. Related-person names, "
                   "addresses, and phone numbers excluded.",
    }
    with open(os.path.join(data_dir, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
        fh.write("\n")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
