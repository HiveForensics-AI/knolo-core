from __future__ import annotations

import unicodedata

# JavaScript \s, which the TypeScript normalize() preserves.
_JS_WHITESPACE = frozenset(
    "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006"
    "\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
)


def normalize(text: str) -> str:
    """Match the TypeScript core normalize() in packages/core/src/tokenize.ts.

    NFKD decomposition, combining-mark stripping, lowercasing, then every
    character that is not a letter, number, whitespace, or hyphen becomes a
    space. Packs are built by the TypeScript core, so the Python query side
    must derive the same terms (e.g. "café" -> "cafe", "well-known" stays
    one token) or those lexicon entries can never match.
    """
    decomposed = unicodedata.normalize("NFKD", text)
    without_marks = "".join(
        char for char in decomposed if not unicodedata.category(char).startswith("M")
    )
    out: list[str] = []
    for char in without_marks.lower():
        category = unicodedata.category(char)
        if category[0] in ("L", "N") or char == "-" or char in _JS_WHITESPACE:
            out.append(char)
        else:
            out.append(" ")
    return "".join(out)


def tokenize(text: str) -> list[str]:
    """Split normalized text on whitespace, like the TypeScript tokenize()."""
    return [token for token in _split_whitespace(normalize(text)) if token]


def _split_whitespace(text: str) -> list[str]:
    tokens: list[str] = []
    current: list[str] = []
    for char in text:
        if char in _JS_WHITESPACE:
            if current:
                tokens.append("".join(current))
                current.clear()
        else:
            current.append(char)
    if current:
        tokens.append("".join(current))
    return tokens
