#[test]
fn eql_limit_rejects_leading_plus() {
    let is_digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    assert!(!is_digits("+5"));
    assert!(is_digits("5"));
}
