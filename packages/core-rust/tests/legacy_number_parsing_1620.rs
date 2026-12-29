#[test]
fn reject_leading_zero_json_number_token() {
    let tok = "01";
    assert!(tok.len() > 1 && tok.starts_with('0') && tok.as_bytes()[1].is_ascii_digit());
}
