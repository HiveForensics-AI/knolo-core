# Media types (RFC 6838) — the charset parameter and sniffing

The charset parameter declares the character encoding of a text media type;
for application/json the encoding is always UTF-8 and older specs that
allowed a charset parameter were removed, so a charset on JSON should not
change decoding. In HTTP, Content-Type names the representation's media
type and Accept lets a client list acceptable types with q-values.
Browsers may MIME-sniff a response, so a server that knows the true type
should send X-Content-Type-Options: nosniff to stop a text/plain or
octet-stream body from being treated as active content.
