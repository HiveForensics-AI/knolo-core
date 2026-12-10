# UTF-8 (RFC 3629) — the encoding rules

UTF-8 encodes one Unicode scalar value in one to four bytes. The table
lists hexadecimal byte ranges for one complete sequence. A dash marks
an unused byte position.

| First | Second | Third | Fourth | Scalar range |
| --- | --- | --- | --- | --- |
| 00-7F | - | - | - | U+0000–U+007F |
| C2-DF | 80-BF | - | - | U+0080–U+07FF |
| E0 | A0-BF | 80-BF | - | U+0800–U+0FFF |
| E1-EC | 80-BF | 80-BF | - | U+1000–U+CFFF |
| ED | 80-9F | 80-BF | - | U+D000–U+D7FF |
| EE-EF | 80-BF | 80-BF | - | U+E000–U+FFFF |
| F0 | 90-BF | 80-BF | 80-BF | U+10000–U+3FFFF |
| F1-F3 | 80-BF | 80-BF | 80-BF | U+40000–U+FFFFF |
| F4 | 80-8F | 80-BF | 80-BF | U+100000–U+10FFFF |

For example, ED 9F BF encodes U+D7FF. The next scalar, U+E000,
begins with EE 80 80. The gap skips the surrogate code points.

Source: [RFC 3629, section 4](https://www.rfc-editor.org/rfc/rfc3629#section-4).
