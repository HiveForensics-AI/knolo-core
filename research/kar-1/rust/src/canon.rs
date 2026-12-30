use serde_json::{Map, Number, Value};
use sha2::{Digest, Sha256};

pub fn digest(value: &Value) -> String {
    let bytes = canonicalize(value).into_bytes();
    let hash = Sha256::digest(bytes);
    let mut hex = String::with_capacity(hash.len() * 2);
    for byte in hash {
        hex.push(HEX[(byte >> 4) as usize] as char);
        hex.push(HEX[(byte & 0x0f) as usize] as char);
    }
    format!("sha256-{hex}")
}

const HEX: &[u8; 16] = b"0123456789abcdef";

enum Frame<'a> {
    Value(&'a Value),
    Raw(&'static str),
    Key(&'a str),
}

pub fn canonicalize(value: &Value) -> String {
    let mut out = String::new();
    let mut stack = vec![Frame::Value(value)];
    while let Some(frame) = stack.pop() {
        match frame {
            Frame::Raw(text) => out.push_str(text),
            Frame::Key(key) => {
                write_canon_string(key, &mut out);
                out.push(':');
            }
            Frame::Value(current) => match current {
                Value::Null => out.push_str("null"),
                Value::Bool(true) => out.push_str("true"),
                Value::Bool(false) => out.push_str("false"),
                Value::Number(number) => write_canon_number(number, &mut out),
                Value::String(text) => write_canon_string(text, &mut out),
                Value::Array(items) => {
                    out.push('[');
                    stack.push(Frame::Raw("]"));
                    for (index, item) in items.iter().enumerate().rev() {
                        stack.push(Frame::Value(item));
                        if index > 0 {
                            stack.push(Frame::Raw(","));
                        }
                    }
                }
                Value::Object(map) => {
                    out.push('{');
                    stack.push(Frame::Raw("}"));
                    let mut keys: Vec<&str> = map.keys().map(String::as_str).collect();
                    keys.sort_by(|left, right| left.encode_utf16().cmp(right.encode_utf16()));
                    for (index, key) in keys.into_iter().enumerate().rev() {
                        stack.push(Frame::Value(&map[key]));
                        stack.push(Frame::Key(key));
                        if index > 0 {
                            stack.push(Frame::Raw(","));
                        }
                    }
                }
            },
        }
    }
    out
}

fn write_canon_number(number: &Number, out: &mut String) {
    if let Some(value) = number.as_i64() {
        if (-9_007_199_254_740_991..=9_007_199_254_740_991).contains(&value) {
            out.push_str(&value.to_string());
            return;
        }
    }
    if let Some(value) = number.as_f64() {
        write_es_f64(value, out);
        return;
    }
    out.push_str(&number.to_string());
}

/// Format an IEEE-754 f64 using ECMAScript Number::toString (RFC 8785 / JCS).
fn write_es_f64(value: f64, out: &mut String) {
    if !value.is_finite() {
        out.push_str("null");
        return;
    }
    if value == 0.0 {
        out.push('0');
        return;
    }
    if value < 0.0 {
        out.push('-');
    }
    let sci = format!("{:e}", value.abs());
    let Some((mantissa, exp_str)) = sci.split_once('e') else {
        out.push_str(&sci);
        return;
    };
    let Ok(exp) = exp_str.parse::<i32>() else {
        out.push_str(&sci);
        return;
    };
    let mut digits: String = mantissa
        .bytes()
        .filter(|&byte| byte != b'.')
        .map(|byte| byte as char)
        .collect();
    while digits.len() > 1 && digits.ends_with('0') {
        digits.pop();
    }
    let k = digits.len() as i32;
    let n = exp + 1;
    if k <= n && n <= 21 {
        out.push_str(&digits);
        for _ in 0..(n - k) {
            out.push('0');
        }
    } else if n > 0 && n <= 21 {
        let split = n as usize;
        out.push_str(&digits[..split]);
        out.push('.');
        out.push_str(&digits[split..]);
    } else if n > -6 && n <= 0 {
        out.push_str("0.");
        for _ in 0..(-n) {
            out.push('0');
        }
        out.push_str(&digits);
    } else {
        if k == 1 {
            out.push_str(&digits);
        } else {
            out.push_str(&digits[..1]);
            out.push('.');
            out.push_str(&digits[1..]);
        }
        let e = n - 1;
        if e >= 0 {
            out.push_str(&format!("e+{e}"));
        } else {
            out.push_str(&format!("e{e}"));
        }
    }
}

fn write_canon_string(text: &str, out: &mut String) {
    out.push('"');
    for ch in text.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{0008}' => out.push_str("\\b"),
            '\u{000c}' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

pub fn obj(entries: Vec<(&str, Value)>) -> Value {
    let mut map = Map::new();
    for (key, value) in entries {
        map.insert(key.to_string(), value);
    }
    Value::Object(map)
}

pub fn string_array(items: &[String]) -> Value {
    Value::Array(items.iter().cloned().map(Value::String).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn matches_es2019_json_stringify_strings_and_numbers() {
        // Exact SHA-256 vectors computed from Node v22 research/kar-1/src/canonicalize.ts.
        assert_eq!(canonicalize(&json!("\u{2028}")), "\"\u{2028}\"");
        assert_eq!(
            digest(&json!("\u{2028}")),
            "sha256-8aa716ff98153a8b537e4e21f27cb75d7ebe92f4754aca11a38ee7a27b714941"
        );
        assert_eq!(canonicalize(&json!("\u{2029}")), "\"\u{2029}\"");
        assert_eq!(
            digest(&json!("\u{2029}")),
            "sha256-301d777bfad5f47e69141d3dfebb34b4f16b755845525ec6076a99c4bc194135"
        );
        assert_eq!(
            digest(&json!("a\u{2028}b\u{2029}c")),
            "sha256-18c6bee2c10cadf5dec772e4b216f9060a21814a302ce989e183178afcf43e1a"
        );

        let vectors: [(&str, &str, &str); 13] = [
            ("1e19", "10000000000000000000", "sha256-54a3c87634d6676581f460f0b80f424441bbb4d844369560a7b1ed2c7bc2b857"),
            ("1e20", "100000000000000000000", "sha256-c344e9487bfbd5c4e03c9fb90d62a5dde5e00b54d55c46e9f4a803aea162b80c"),
            ("1e21", "1e+21", "sha256-241c4643fa70b1dcde1205b71be4e3bebb17e9f880c8e1a33d0ead6c27271d3c"),
            ("-1e20", "-100000000000000000000", "sha256-5f3725f6fc4fe716df8b9645fc2deb96a0d4e3bef082c131e231fa8785dfb498"),
            ("-1e21", "-1e+21", "sha256-d1b781c586a6becc3c6bba876b259268cbead2c6085737f4799c2fd0607f55a4"),
            ("1e-6", "0.000001", "sha256-159fb29a827ad04b260aa6c8ab6d8637f8f2b38af5c4f3cb49d6a21205e040f8"),
            ("1e-7", "1e-7", "sha256-5b33e02f2c5103a05d32f6ba9cb058294452bfbf393967f68bb30c1bdcbbab22"),
            ("-1e-6", "-0.000001", "sha256-49ff0983cc219e6ecc913f851c68a92a585ed553098b80c7f7e8e35b726a5960"),
            ("-0.0", "0", "sha256-5feceb66ffc86f38d952786c6d696c79c2dbc239dd4e91b46729d73a27fb57e9"),
            ("0.1", "0.1", "sha256-14be4b45f18e0d8c67b4f719b5144eee88497e413709d11d85b096d8e2346310"),
            ("1.5e21", "1.5e+21", "sha256-2ce57edafd4986d7ab7ed401a2f64d50eb4482ba01766409ffb78316323910b8"),
            ("5e-324", "5e-324", "sha256-c46e7ca1be4c8734f373a56530787288fa2058d73d07855e9247e949f811a42a"),
            ("1.7976931348623157e308", "1.7976931348623157e+308", "sha256-c2784e1abd6317452708f3fbf9641c16b959561bc621a1d408c23a20aa2cb585"),
        ];
        for (raw, expected_canon, expected_digest) in vectors {
            let parsed: Value = serde_json::from_str(raw).expect("parse number");
            assert_eq!(canonicalize(&parsed), expected_canon, "canon mismatch for {raw}");
            assert_eq!(digest(&parsed), expected_digest, "digest mismatch for {raw}");
        }

        let utf16_obj = json!({"\u{e000}": 1, "\u{10000}": 2});
        assert_eq!(
            digest(&utf16_obj),
            "sha256-9d4cdc71dda603c42f9b21d88d0c2ffc31a76cd1bd461d7359406cf169845f1e"
        );

        // Large integers above MAX_SAFE_INTEGER follow JS JSON.parse IEEE-754 + ES2019 toString.
        for (raw, expected) in [
            ("9007199254740991", "9007199254740991"),
            ("9007199254740992", "9007199254740992"),
            ("9007199254740993", "9007199254740992"),
            ("9223372036854775807", "9223372036854776000"),
            ("18446744073709551615", "18446744073709552000"),
            ("10000000000000000001", "10000000000000000000"),
        ] {
            let parsed: Value = serde_json::from_str(raw).expect("parse big int");
            assert_eq!(canonicalize(&parsed), expected, "big int mismatch for {raw}");
        }
    }

    #[test]
    fn canonicalize_handles_deeply_nested_json_iteratively() {
        let depth = 4096usize;
        let mut current = Value::from(1);
        for _ in 0..depth {
            current = Value::Array(vec![current]);
        }
        let canon = canonicalize(&current);
        assert_eq!(canon.len(), depth * 2 + 1);
        assert!(canon.starts_with(&"[".repeat(depth)));
        assert!(canon.ends_with(&"]".repeat(depth)));

        // Iteratively unwind so serde_json::Value Drop never overflows test thread stack.
        let mut cursor = current;
        while let Value::Array(mut items) = cursor {
            if let Some(child) = items.pop() {
                cursor = child;
            } else {
                break;
            }
        }

        // Also verify deeply nested objects iteratively.
        let mut obj_current = Value::from(1);
        for _ in 0..depth {
            let mut m = Map::new();
            m.insert("a".to_string(), obj_current);
            obj_current = Value::Object(m);
        }
        let obj_canon = canonicalize(&obj_current);
        assert!(obj_canon.starts_with("{\"a\":{\"a\":"));
        assert!(obj_canon.ends_with(&"}".repeat(depth)));
        let mut obj_cursor = obj_current;
        while let Value::Object(mut m) = obj_cursor {
            if let Some(child) = m.remove("a") {
                obj_cursor = child;
            } else {
                break;
            }
        }
    }
}
