# GST input tax credit (ITC) reconciliation checklist

Original checklist for a monthly ITC reconciliation between the purchase
register, GSTR-2B, and GSTR-3B. Written for this pack under Apache-2.0.
General information only, not tax advice; verify against current GST law
and notifications before filing.

## Before you start

- Freeze the purchase register for the tax period: vendor GSTIN, invoice
  number and date, taxable value, tax heads (IGST, CGST, SGST), and the
  ITC amount claimed per invoice.
- Download GSTR-2B for the same period from the GST portal and keep the
  file unchanged as evidence.
- Keep the draft GSTR-3B Table 4 figures beside both files.

## Match, in this order

1. **Exact match.** GSTIN + invoice number + invoice date + taxable value
   agree in the register and GSTR-2B. Claim the ITC.
2. **Date mismatch.** Same invoice, different date (supplier reported in
   a later period). Claim only when the invoice appears in GSTR-2B for
   the period in which you claim it.
3. **Value mismatch.** Taxable value or tax amount differs. Claim the
   lower of the register amount and the GSTR-2B amount, and log the
   difference for supplier follow-up.
4. **In register, not in GSTR-2B.** Do not claim yet. Ask the supplier to
   report the invoice; track it in a pending list with the supplier
   contact date.
5. **In GSTR-2B, not in register.** Check for a missed purchase entry or
   a wrong-GSTIN invoice. Book it only after the underlying invoice and
   goods/service receipt are verified.

## Eligibility screens

- Blocked credits under Section 17(5) (for example motor vehicles,
  food and beverages, personal-use items) are excluded even when they
  appear in GSTR-2B.
- ITC on capital goods and inputs follows the same matching rule; keep
  the asset register reference with the invoice.
- Reverse-charge purchases are reconciled separately: ITC follows
  payment of the reverse-charge liability, not the supplier's return.
- Imports are matched to the bill of entry, not GSTR-2B.

## Timing rules to verify each month

- Claim ITC only for invoices reflected in GSTR-2B for the claim period.
- Track the Section 16(4) deadline: ITC for an invoice must be claimed
  by the statutory last date for that financial year.
- Track the 180-day payment rule: if the supplier is not paid within
  180 days of the invoice date, reverse the ITC with interest and
  reclaim it when payment is made.

## Close-out

- Total ITC claimed in GSTR-3B Table 4 equals exact matches plus
  lower-of-two value-mismatch claims, minus reversals.
- The pending list (register-only invoices) carries an owner and a
  follow-up date for every line.
- File the reconciliation workbook, GSTR-2B download, and supplier
  follow-up log together for the period.
