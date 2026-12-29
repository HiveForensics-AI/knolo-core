# Notice

This example pack is licensed under Apache-2.0 (see `LICENSE`).

Data provenance:

- Base compilation: `wjewell3/recent-sec-form-d-offerings` on Hugging Face,
  released under CC0 1.0, derived from U.S. Securities and Exchange
  Commission EDGAR data (public domain).
- `total_offering_amount`, `total_amount_sold`, and `industry_group` were
  extracted from each filing's EDGAR primary document
  (`primary_doc.xml`) with a corporate-field whitelist.

Privacy boundary: Form D filings also contain related-person (executive /
director) names, addresses, and issuer phone numbers. None of that is in
this pack. The snapshot contains issuer-level fields only: accession, CIK,
issuer name, form, filed date, business state, incorporation state, SIC
code, industry group, offering amounts, and the EDGAR link. `verify.mjs`
fails if the snapshot columns or content drift from that whitelist.

No endorsement by the SEC, EDGAR, or the dataset author is implied. Amounts
are as filed, unaudited, and may be amended by later Form D/A filings. This
pack is a finding aid, not investment advice.
