# WooCommerce product import preflight

Run these checks on the import file before it touches a store. A failed
preflight is cheap; a bad import into a live catalog is not.

## File shape

- One header row, UTF-8, comma separated. Reject files saved with a
  UTF-8 byte order mark unless the importer is known to strip it.
- Required columns for a product import: SKU, name, regular price,
  stock quantity. Optional columns (GTIN, categories, images, weight)
  may be absent as columns, but a present column must be consistent.
- No merged cells, no totals row at the bottom, no blank rows inside
  the data block. Blank lines after the last data row are harmless;
  blank rows between products usually mean a truncated export.

## Row-level rules

- SKU is the identity of a product across runs. Every row needs a
  non-empty SKU, and SKUs must be unique inside one file. A duplicate
  SKU makes the import order-dependent: the last row wins, silently.
- Regular price must parse as a number greater than zero. A price of
  zero usually means "price unknown", not "free"; hold those rows out
  of the import instead of publishing a free product.
- Stock quantity must be an integer greater than or equal to zero.
  Negative stock and fractional stock are export bugs, not data.
- A missing GTIN stays missing. Never invent a barcode to fill the
  column; a blank is honest, a fabricated GTIN poisons every later
  marketplace feed that trusts it.

## Counts to record before importing

Record the row count, the count of rows with a GTIN, the count with a
missing GTIN, and the count with an invalid GTIN check digit. These
four numbers are the baseline for the post-import acceptance check:
the store must be able to explain every row in the file.
