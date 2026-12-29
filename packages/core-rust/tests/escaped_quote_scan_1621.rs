#[test]
fn scan_past_escaped_quote() {
    let s = r#"a"b"#;
    let bytes = s.as_bytes();
    let mut i = 0;
    let mut escaped = false;
    let mut saw_end = false;
    while i < bytes.len() {
        if escaped {
            escaped = false;
        } else if bytes[i] == b'\' {
            escaped = true;
        } else if bytes[i] == b'"' {
            saw_end = true;
            break;
        }
        i += 1;
    }
    assert!(!saw_end);
}
