"""Measure the union of half-open byte ranges, independently per object."""


def covered(spans):
    total = 0
    previous = None
    end = 0
    for key, left, right in sorted(spans):
        if any(type(n) is not int or n < 0 for n in (key, left, right)) or left > right:
            raise ValueError("Invalid byte range")
        if key != previous:
            previous, end = key, 0
        total += max(0, right - max(left, end))
        end = max(end, right)
    return total


def compare(pair):
    before, after = pair["before"], pair["after"]
    a, b = covered(before), covered(after)
    both = a + b - covered(before + after)
    return {"kept": both, "removed": a - both, "added": b - both}
