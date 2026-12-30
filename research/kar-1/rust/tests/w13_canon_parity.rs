use kar1_research::evaluate;
use serde_json::{json, Value};

#[test]
fn evaluate_roots_match_js_canonicalize_on_u2028_u2029_and_es2019_floats() {
    let q_ls = evaluate(&json!({}), &json!({}), &json!("\u{2028}"), &json!({}));
    assert_eq!(
        q_ls["roots"]["queryRoot"],
        "sha256-8aa716ff98153a8b537e4e21f27cb75d7ebe92f4754aca11a38ee7a27b714941"
    );

    let q_ps = evaluate(&json!({}), &json!({}), &json!("\u{2029}"), &json!({}));
    assert_eq!(
        q_ps["roots"]["queryRoot"],
        "sha256-301d777bfad5f47e69141d3dfebb34b4f16b755845525ec6076a99c4bc194135"
    );

    for (raw, expected) in [
        ("1e19", "sha256-54a3c87634d6676581f460f0b80f424441bbb4d844369560a7b1ed2c7bc2b857"),
        ("1e20", "sha256-c344e9487bfbd5c4e03c9fb90d62a5dde5e00b54d55c46e9f4a803aea162b80c"),
        ("1e21", "sha256-241c4643fa70b1dcde1205b71be4e3bebb17e9f880c8e1a33d0ead6c27271d3c"),
        ("1e-6", "sha256-159fb29a827ad04b260aa6c8ab6d8637f8f2b38af5c4f3cb49d6a21205e040f8"),
        ("1e-7", "sha256-5b33e02f2c5103a05d32f6ba9cb058294452bfbf393967f68bb30c1bdcbbab22"),
    ] {
        let num_val: Value = serde_json::from_str(raw).unwrap();
        let out = evaluate(&json!({}), &json!({}), &json!("q"), &num_val);
        assert_eq!(out["roots"]["planRoot"], expected, "planRoot mismatch for {raw}");
    }
}
