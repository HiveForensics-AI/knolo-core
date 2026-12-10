# Media types (RFC 6838) — the type/subtype syntax

A media type is type "/" subtype, optionally followed by parameters, such
as text/html; charset=utf-8. The type and subtype are case-insensitive ASCII
tokens. The top-level types are application, audio, font, example, image,
message, model, multipart, and text. A subtype may carry a structured suffix
after a plus sign, such as application/ld+json or image/svg+xml, which names
the underlying serialization. Parameters are separated by semicolons and
each is name=value.
