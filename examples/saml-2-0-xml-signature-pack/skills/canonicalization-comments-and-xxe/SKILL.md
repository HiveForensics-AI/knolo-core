# Parser Hardening: XXE, XML Comment Splitting, and Canonicalization

Even when a signature covers the right node, XML parser quirks let attackers alter the extracted username or read local server files.

## XML parser security settings

- Disable DTD declarations (`disallow-doctype-decl`), external general entities, external parameter entities, and XInclude unconditionally before parsing any SAML payload (prevents XXE and Billion Laughs entity-expansion DoS).
- Verify `<ds:CanonicalizationMethod>` uses Exclusive XML Canonicalization (`http://www.w3.org/2001/10/xml-exc-c14n#` WITHOUT comments unless explicitly required) and allow only modern digest/signature algorithms (`sha256`+, `rsa-sha256`, `ecdsa-sha256`; reject `sha1` and XSLT transforms in `<ds:Transforms>`!).

## Defeating XML comment truncation (`admin<!--ignored-->@corp.com`)

- Some XML APIs return only the FIRST text child node of `<saml:NameID>`, turning `admin<!--x-->@evil.com` into `admin` after verifying a valid signature minted for `admin@evil.com`!
- Always concatenate ALL text children (ignoring comment nodes ONLY after verifying canonicalization rules, or better: reject any `<saml:NameID>` or attribute value element containing XML comment nodes or child elements altogether).
