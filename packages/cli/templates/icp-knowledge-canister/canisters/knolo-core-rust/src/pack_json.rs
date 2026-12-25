//! JSON as the TypeScript pack reader sees it.
//!
//! A pack section is any JSON text, not only the text `buildPack` writes, so a
//! field has to be found by its place in the document. Migration also hashes
//! JSON that TypeScript reads and writes again, which is why `stringify`
//! follows `JSON.stringify`. Strings are UTF-16 because JSON can hold an
//! unpaired surrogate and `JSON.stringify` keeps it.

use std::collections::HashMap;

use crate::KnoloError;

const MAX_DEPTH: usize = 128;

#[derive(Debug, Clone, PartialEq)]
pub(crate) enum PackJson {
    Null,
    Bool(bool),
    Number(f64),
    String(Vec<u16>),
    Array(Vec<PackJson>),
    Object(Vec<(Vec<u16>, PackJson)>),
}

impl PackJson {
    pub(crate) fn parse(text: &str) -> Result<Self, KnoloError> {
        let mut parser = Parser { text, index: 0 };
        let value = parser.value(0)?;
        parser.skip_whitespace();
        if parser.index != text.len() {
            return Err(invalid("trailing characters"));
        }
        Ok(value)
    }

    /// An object with these entries, in the order `Object.keys` lists them.
    pub(crate) fn object(entries: Vec<(Vec<u16>, PackJson)>) -> Self {
        PackJson::Object(in_javascript_order(entries))
    }

    pub(crate) fn get(&self, key: &str) -> Option<&PackJson> {
        match self {
            PackJson::Object(entries) => entries
                .iter()
                .find(|(name, _)| name.iter().copied().eq(key.encode_utf16()))
                .map(|(_, value)| value),
            _ => None,
        }
    }

    pub(crate) fn as_array(&self) -> Option<&[PackJson]> {
        match self {
            PackJson::Array(items) => Some(items),
            _ => None,
        }
    }

    pub(crate) fn as_number(&self) -> Option<f64> {
        match self {
            PackJson::Number(value) => Some(*value),
            _ => None,
        }
    }

    pub(crate) fn as_string(&self) -> Option<String> {
        match self {
            PackJson::String(units) => String::from_utf16(units).ok(),
            _ => None,
        }
    }

    /// The number as a `u32`, if it is one.
    pub(crate) fn as_u32(&self) -> Option<u32> {
        let value = self.as_number()?;
        (value.fract() == 0.0 && (0.0..=f64::from(u32::MAX)).contains(&value))
            .then_some(value as u32)
    }

    /// Whether JavaScript treats the value as true.
    pub(crate) fn is_truthy(&self) -> bool {
        match self {
            PackJson::Null => false,
            PackJson::Bool(value) => *value,
            PackJson::Number(value) => *value != 0.0,
            PackJson::String(units) => !units.is_empty(),
            PackJson::Array(_) | PackJson::Object(_) => true,
        }
    }

    /// The text `JSON.stringify` writes for this value.
    pub(crate) fn stringify(&self) -> String {
        let mut out = String::new();
        self.write(&mut out);
        out
    }

    fn write(&self, out: &mut String) {
        match self {
            PackJson::Null => out.push_str("null"),
            PackJson::Bool(value) => out.push_str(if *value { "true" } else { "false" }),
            PackJson::Number(value) => write_number(*value, out),
            PackJson::String(units) => write_string(units, out),
            PackJson::Array(items) => {
                out.push('[');
                for (index, item) in items.iter().enumerate() {
                    if index > 0 {
                        out.push(',');
                    }
                    item.write(out);
                }
                out.push(']');
            }
            PackJson::Object(entries) => {
                out.push('{');
                for (index, (key, value)) in entries.iter().enumerate() {
                    if index > 0 {
                        out.push(',');
                    }
                    write_string(key, out);
                    out.push(':');
                    value.write(out);
                }
                out.push('}');
            }
        }
    }
}

fn invalid(reason: &str) -> KnoloError {
    KnoloError::InvalidPack(format!("invalid JSON: {reason}"))
}

struct Parser<'a> {
    text: &'a str,
    index: usize,
}

impl Parser<'_> {
    fn peek(&self) -> Option<u8> {
        self.text.as_bytes().get(self.index).copied()
    }

    fn skip_whitespace(&mut self) {
        while matches!(self.peek(), Some(b' ' | b'\t' | b'\n' | b'\r')) {
            self.index += 1;
        }
    }

    fn eat(&mut self, byte: u8) -> bool {
        let found = self.peek() == Some(byte);
        self.index += usize::from(found);
        found
    }

    fn value(&mut self, depth: usize) -> Result<PackJson, KnoloError> {
        if depth > MAX_DEPTH {
            return Err(invalid("nested too deeply"));
        }
        self.skip_whitespace();
        match self.peek() {
            Some(b'{') => self.object(depth),
            Some(b'[') => self.array(depth),
            Some(b'"') => self.string().map(PackJson::String),
            Some(b'-' | b'0'..=b'9') => self.number(),
            _ => self.literal(),
        }
    }

    fn literal(&mut self) -> Result<PackJson, KnoloError> {
        for (name, value) in [
            ("null", PackJson::Null),
            ("true", PackJson::Bool(true)),
            ("false", PackJson::Bool(false)),
        ] {
            if self.text[self.index..].starts_with(name) {
                self.index += name.len();
                return Ok(value);
            }
        }
        Err(invalid("expected a value"))
    }

    fn array(&mut self, depth: usize) -> Result<PackJson, KnoloError> {
        self.index += 1;
        let mut items = Vec::new();
        self.skip_whitespace();
        if self.eat(b']') {
            return Ok(PackJson::Array(items));
        }
        loop {
            items.push(self.value(depth + 1)?);
            self.skip_whitespace();
            if self.eat(b']') {
                return Ok(PackJson::Array(items));
            }
            if !self.eat(b',') {
                return Err(invalid("expected ',' or ']'"));
            }
        }
    }

    fn object(&mut self, depth: usize) -> Result<PackJson, KnoloError> {
        self.index += 1;
        let mut entries = Vec::new();
        self.skip_whitespace();
        if self.eat(b'}') {
            return Ok(PackJson::Object(entries));
        }
        loop {
            self.skip_whitespace();
            if self.peek() != Some(b'"') {
                return Err(invalid("expected a key"));
            }
            let key = self.string()?;
            self.skip_whitespace();
            if !self.eat(b':') {
                return Err(invalid("expected ':'"));
            }
            entries.push((key, self.value(depth + 1)?));
            self.skip_whitespace();
            if self.eat(b'}') {
                return Ok(PackJson::object(entries));
            }
            if !self.eat(b',') {
                return Err(invalid("expected ',' or '}'"));
            }
        }
    }

    fn number(&mut self) -> Result<PackJson, KnoloError> {
        let start = self.index;
        self.eat(b'-');
        if !self.eat(b'0') && self.digits() == 0 {
            return Err(invalid("expected a digit"));
        }
        if self.eat(b'.') && self.digits() == 0 {
            return Err(invalid("expected a digit"));
        }
        if self.eat(b'e') || self.eat(b'E') {
            let _ = self.eat(b'+') || self.eat(b'-');
            if self.digits() == 0 {
                return Err(invalid("expected a digit"));
            }
        }
        self.text[start..self.index]
            .parse()
            .map(PackJson::Number)
            .map_err(|_| invalid("expected a number"))
    }

    fn digits(&mut self) -> usize {
        let start = self.index;
        while matches!(self.peek(), Some(b'0'..=b'9')) {
            self.index += 1;
        }
        self.index - start
    }

    fn string(&mut self) -> Result<Vec<u16>, KnoloError> {
        self.index += 1;
        let mut units = Vec::new();
        loop {
            let character = self.text[self.index..]
                .chars()
                .next()
                .ok_or_else(|| invalid("unterminated string"))?;
            self.index += character.len_utf8();
            match character {
                '"' => return Ok(units),
                '\\' => units.push(self.escape()?),
                '\0'..='\u{1f}' => return Err(invalid("control character in a string")),
                _ => units.extend_from_slice(character.encode_utf16(&mut [0; 2])),
            }
        }
    }

    fn escape(&mut self) -> Result<u16, KnoloError> {
        let byte = self.peek().ok_or_else(|| invalid("unterminated string"))?;
        self.index += 1;
        Ok(match byte {
            b'"' | b'\\' | b'/' => u16::from(byte),
            b'b' => 0x08,
            b'f' => 0x0c,
            b'n' => 0x0a,
            b'r' => 0x0d,
            b't' => 0x09,
            b'u' => {
                let digits = self
                    .text
                    .get(self.index..self.index + 4)
                    .filter(|digits| digits.bytes().all(|digit| digit.is_ascii_hexdigit()))
                    .ok_or_else(|| invalid("expected four hex digits"))?;
                self.index += 4;
                u16::from_str_radix(digits, 16).map_err(|_| invalid("expected four hex digits"))?
            }
            _ => return Err(invalid("unknown escape")),
        })
    }
}

/// The entries an object keeps, in the order `Object.keys` lists them: a
/// repeated key keeps its first place and its last value, and array indexes
/// come first, in ascending order.
fn in_javascript_order(entries: Vec<(Vec<u16>, PackJson)>) -> Vec<(Vec<u16>, PackJson)> {
    let mut places = HashMap::with_capacity(entries.len());
    let mut kept: Vec<(Vec<u16>, PackJson)> = Vec::with_capacity(entries.len());
    for (key, value) in entries {
        if let Some(place) = places.get(&key) {
            let place: usize = *place;
            kept[place].1 = value;
        } else {
            places.insert(key.clone(), kept.len());
            kept.push((key, value));
        }
    }
    // The sort is stable, so the other keys stay in the order they came.
    kept.sort_by_key(|(key, _)| array_index(key).unwrap_or(u32::MAX));
    kept
}

/// The array index a key spells, from 0 to 2^32 - 2.
fn array_index(key: &[u16]) -> Option<u32> {
    let text = String::from_utf16(key).ok()?;
    let index = text.parse::<u32>().ok()?;
    (index != u32::MAX && index.to_string() == text).then_some(index)
}

fn write_string(units: &[u16], out: &mut String) {
    out.push('"');
    for character in char::decode_utf16(units.iter().copied()) {
        match character {
            Ok('"') => out.push_str("\\\""),
            Ok('\\') => out.push_str("\\\\"),
            Ok('\u{8}') => out.push_str("\\b"),
            Ok('\u{c}') => out.push_str("\\f"),
            Ok('\n') => out.push_str("\\n"),
            Ok('\r') => out.push_str("\\r"),
            Ok('\t') => out.push_str("\\t"),
            Ok(control @ '\0'..='\u{1f}') => {
                out.push_str(&format!("\\u{:04x}", u32::from(control)));
            }
            Ok(character) => out.push(character),
            Err(unpaired) => {
                out.push_str(&format!("\\u{:04x}", unpaired.unpaired_surrogate()));
            }
        }
    }
    out.push('"');
}

/// `Number::toString` of ECMA-262, and `null` for a number JSON cannot hold.
fn write_number(value: f64, out: &mut String) {
    if !value.is_finite() {
        out.push_str("null");
        return;
    }
    if value == 0.0 {
        out.push('0');
        return;
    }
    // `{:e}` gives the shortest digits that read back as the same number. When
    // two such texts are equally close it rounds up and JavaScript takes the
    // even digit, which is what formatting to a fixed length does.
    let shortest = format!("{:e}", value.abs());
    let decimals = shortest.split_once('.').map_or(0, |(_, rest)| {
        rest.find('e').unwrap_or(rest.len())
    });
    let rounded = format!("{:.*e}", decimals, value.abs());
    let text = if rounded.parse() == Ok(value.abs()) { rounded } else { shortest };
    let (mantissa, exponent) = text.split_once('e').expect("exponent form");
    let digits = mantissa.replace('.', "");
    let point = exponent.parse::<i32>().expect("exponent") + 1;
    let count = digits.len() as i32;
    if value < 0.0 {
        out.push('-');
    }
    if (count..=21).contains(&point) {
        out.push_str(&digits);
        out.push_str(&"0".repeat((point - count) as usize));
    } else if (1..=21).contains(&point) {
        let (whole, fraction) = digits.split_at(point as usize);
        out.push_str(&format!("{whole}.{fraction}"));
    } else if (-5..=0).contains(&point) {
        out.push_str(&format!("0.{}{digits}", "0".repeat(-point as usize)));
    } else {
        let (first, rest) = digits.split_at(1);
        let dot = if rest.is_empty() { "" } else { "." };
        let sign = if point > 0 { '+' } else { '-' };
        out.push_str(&format!("{first}{dot}{rest}e{sign}{}", (point - 1).abs()));
    }
}

#[cfg(test)]
mod tests {
    use super::PackJson;

    fn rewrite(text: &str) -> String {
        PackJson::parse(text).unwrap().stringify()
    }

    #[test]
    fn writes_what_json_stringify_writes() {
        // Every pair is `JSON.stringify(JSON.parse(left)) === right` in Node.
        for (text, expected) in [
            (r#" { "b" : 1 , "a" : [ true , null ] } "#, r#"{"b":1,"a":[true,null]}"#),
            (r#"{"b":1,"10":2,"9":3,"01":4}"#, r#"{"9":3,"10":2,"b":1,"01":4}"#),
            (r#"{"4294967295":1,"4294967294":2}"#, r#"{"4294967294":2,"4294967295":1}"#),
            (r#"{"a":1,"b":2,"a":3}"#, r#"{"a":3,"b":2}"#),
            (r#""\u00e9\/\u0041\n\u001f\u007f\u2028""#, "\"\u{e9}/A\\n\\u001f\u{7f}\u{2028}\""),
            (r#""\uD800x\udc00""#, r#""\ud800x\udc00""#),
            ("[-0,1.0,1e3,0.1,-2.50]", "[0,1,1000,0.1,-2.5]"),
            ("[1e21,123456789012345680000,1e-6,1e-7,1.5e-9]", "[1e+21,123456789012345680000,0.000001,1e-7,1.5e-9]"),
            ("[9007199254740993,5e-324,1e999]", "[9007199254740992,5e-324,null]"),
            // Halfway between two shortest forms, JavaScript takes the even digit.
            ("[767459950642660.25,950176791520789.25]", "[767459950642660.2,950176791520789.2]"),
        ] {
            assert_eq!(rewrite(text), expected, "{text}");
        }
    }

    #[test]
    fn rejects_what_json_parse_rejects() {
        for text in [
            "", "nul", "[1,]", "{\"a\":1,}", "{a:1}", "01", "1.", ".5", "+1", "1e", "-",
            "\"\t\"", "\"\\x\"", "\"\\u12\"", "\"", "[1] 2", "\u{feff}1",
        ] {
            assert!(PackJson::parse(text).is_err(), "{text:?}");
        }
    }

    #[test]
    fn stops_before_deep_nesting_exhausts_the_stack() {
        let text = "[".repeat(100_000);
        assert!(PackJson::parse(&text).is_err());
    }
}
