# Unicode normalization (UAX #15) — the four forms

Unicode defines four normalization forms. NFC composes a string to the
canonical composed form. NFD decomposes it to canonical code points. NFKC
and NFKD apply compatibility mappings (which fold things like ligatures,
fullwidth letters, and the Kelvin sign to their plain equivalents) before
composing or decomposing. Canonical normalization (NFC/NFD) never changes
the text's meaning; compatibility normalization (NFKC/NFKD) can, so it is
used for identifiers and search, not for storing text that must round-trip.
