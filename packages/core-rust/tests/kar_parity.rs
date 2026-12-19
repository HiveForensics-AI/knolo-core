//! Cross-runtime parity regressions for KAR v1 anchor witness ordering and
//! strict Gregorian calendar date validation.

use std::fs;
use std::path::PathBuf;

use knolo_core_rust::{evaluate_kar_v5, verify_kar_v5};

const TS_SUPPORT_ANCHOR_NODE: &str =
    "sha256-ca9862ca023562276ebeeaf7b94f0c57215b461943ad3ed5e068943b417e17f8";
const TS_SUPPORT_ANCHOR_ROOT: &str =
    "sha256-b59af90b2aace7ca0c396d89d4f6616d5743da2edab851a6474154da532a3256";
const TS_SUPPORT_KAR_ROOT_OMITTED_FIRST: &str =
    "sha256-bfbcf0d9b2845137ac5c9ac09470fc8166af5a62e8d3b56dba26a0bb3e749fec";
const TS_SUPPORT_KAR_ROOT_EMPTY_FIRST: &str =
    "sha256-85747a17e9ab06c8f13cba42a8d1fbacd45e94edd4d9fc5f32d5559fcc740172";

fn load_support_fixture() -> (Vec<u8>, String, String, String) {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let manifest_text =
        fs::read_to_string(root.join("tests/fixtures/kar-v1/cases.json")).expect("KAR v1 fixtures");
    // Locate the "support" case object by scanning the manifest text minimally.
    let support_start = manifest_text
        .find("\"id\": \"support\"")
        .or_else(|| manifest_text.find("\"id\":\"support\""))
        .expect("support case");
    let slice = &manifest_text[support_start..];
    let image_hex = extract_json_string(slice, "imageHex");
    let proposition = extract_json_string(slice, "proposition");
    let sidecar = extract_json_object(slice, "sidecar");
    let plan = extract_json_object(slice, "plan");
    (decode_hex(&image_hex), sidecar, proposition, plan)
}

fn decode_hex(text: &str) -> Vec<u8> {
    assert_eq!(text.len() % 2, 0, "image hex length");
    (0..text.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&text[i..i + 2], 16).expect("hex byte"))
        .collect()
}

fn extract_json_string(haystack: &str, key: &str) -> String {
    let needle = format!("\"{key}\"");
    let pos = haystack.find(&needle).unwrap_or_else(|| panic!("missing {key}"));
    let after_key = &haystack[pos + needle.len()..];
    let colon = after_key.find(':').expect("colon");
    let after_colon = after_key[colon + 1..].trim_start();
    assert!(after_colon.starts_with('"'), "{key} must be string");
    let mut out = String::new();
    let mut chars = after_colon[1..].chars();
    while let Some(ch) = chars.next() {
        match ch {
            '"' => return out,
            '\\' => match chars.next().expect("escape") {
                '"' => out.push('"'),
                '\\' => out.push('\\'),
                'n' => out.push('\n'),
                other => out.push(other),
            },
            other => out.push(other),
        }
    }
    panic!("unterminated string for {key}");
}

fn extract_json_object(haystack: &str, key: &str) -> String {
    let needle = format!("\"{key}\"");
    let pos = haystack.find(&needle).unwrap_or_else(|| panic!("missing {key}"));
    let after_key = &haystack[pos + needle.len()..];
    let colon = after_key.find(':').expect("colon");
    let start = after_key[colon + 1..]
        .find('{')
        .map(|offset| colon + 1 + offset)
        .expect("object start");
    let bytes = after_key.as_bytes();
    let mut depth = 0usize;
    let mut in_string = false;
    let mut escaped = false;
    for (idx, &byte) in bytes[start..].iter().enumerate() {
        if in_string {
            if escaped {
                escaped = false;
            } else if byte == b'\\' {
                escaped = true;
            } else if byte == b'"' {
                in_string = false;
            }
            continue;
        }
        match byte {
            b'"' => in_string = true,
            b'{' => depth += 1,
            b'}' => {
                depth -= 1;
                if depth == 0 {
                    return after_key[start..start + idx + 1].to_string();
                }
            }
            _ => {}
        }
    }
    panic!("unterminated object for {key}");
}

fn plan_with_witness(base_plan: &str, witness_json: &str) -> String {
    let anchor_obj = extract_json_object(base_plan, "anchor");
    let replacement = format!(r#"{{"mode":"supplied","witness":{witness_json}}}"#);
    assert!(base_plan.contains(&anchor_obj), "base plan must contain anchor object");
    base_plan.replacen(&anchor_obj, &replacement, 1)
}

#[test]
fn supplied_anchor_witness_orders_omitted_query_term_before_empty_string() {
    let (image, sidecar, proposition, base_plan) = load_support_fixture();
    let witness_omitted_first = format!(
        r#"[{{"nodeId":"{TS_SUPPORT_ANCHOR_NODE}"}},{{"nodeId":"{TS_SUPPORT_ANCHOR_NODE}","queryTerm":""}}]"#
    );
    let witness_empty_first = format!(
        r#"[{{"nodeId":"{TS_SUPPORT_ANCHOR_NODE}","queryTerm":""}},{{"nodeId":"{TS_SUPPORT_ANCHOR_NODE}"}}]"#
    );
    let plan_omitted_first = plan_with_witness(&base_plan, &witness_omitted_first);
    let plan_empty_first = plan_with_witness(&base_plan, &witness_empty_first);

    let eval_a = evaluate_kar_v5(&image, &sidecar, &proposition, &plan_omitted_first)
        .expect("omitted-first evaluation");
    let eval_b = evaluate_kar_v5(&image, &sidecar, &proposition, &plan_empty_first)
        .expect("empty-first evaluation");

    let anchor_root_a = extract_json_string(&eval_a.json, "anchorRoot");
    let anchor_root_b = extract_json_string(&eval_b.json, "anchorRoot");
    assert_eq!(anchor_root_a, TS_SUPPORT_ANCHOR_ROOT);
    assert_eq!(
        anchor_root_b, TS_SUPPORT_ANCHOR_ROOT,
        "swapping omitted queryTerm and empty queryTerm must produce the same anchorRoot"
    );
    assert_eq!(eval_a.kar_root, TS_SUPPORT_KAR_ROOT_OMITTED_FIRST);
    assert_eq!(eval_b.kar_root, TS_SUPPORT_KAR_ROOT_EMPTY_FIRST);

    assert!(verify_kar_v5(&image, &sidecar, &proposition, &plan_omitted_first, &eval_a.json).ok);
    assert!(verify_kar_v5(&image, &sidecar, &proposition, &plan_empty_first, &eval_b.json).ok);
}

#[test]
fn plan_as_of_rejects_impossible_calendar_dates() {
    let (image, sidecar, proposition, base_plan) = load_support_fixture();
    for bad_date in [
        "2026-02-30",
        "2025-02-29",
        "1900-02-29",
        "2026-04-31",
        "2026-13-01",
        "2026-00-10",
        "2026-01-00",
        "0000-01-01",
        "9999-99-99",
    ] {
        let plan = base_plan.replacen("\"2026-06-01\"", &format!("\"{bad_date}\""), 1);
        let eval = evaluate_kar_v5(&image, &sidecar, &proposition, &plan)
            .expect("invalid plan yields PLAN_INVALID evaluation");
        assert_eq!(
            eval.status, "PLAN_INVALID",
            "plan.asOf={bad_date} must be rejected"
        );
        assert_eq!(eval.code.as_deref(), Some("KAR_PLAN_INVALID"));
    }

    for good_date in ["2024-02-29", "2000-02-29", "2026-06-01"] {
        let plan = base_plan.replacen("\"2026-06-01\"", &format!("\"{good_date}\""), 1);
        let eval = evaluate_kar_v5(&image, &sidecar, &proposition, &plan)
            .expect("valid plan evaluation");
        assert_eq!(
            eval.status, "SATISFIED",
            "plan.asOf={good_date} must be accepted"
        );
    }
}

#[test]
fn binding_valid_dates_reject_impossible_calendar_dates() {
    let (image, sidecar, proposition, base_plan) = load_support_fixture();
    let needle = "\"requirements\": [";
    let alt_needle = "\"requirements\":[";
    let matched = if sidecar.contains(needle) {
        needle
    } else {
        assert!(sidecar.contains(alt_needle), "binding requirements field");
        alt_needle
    };

    for (field, bad_date) in [
        ("validFrom", "2026-02-30"),
        ("validFrom", "2025-02-29"),
        ("validUntil", "1900-02-29"),
        ("validUntil", "2026-04-31"),
        ("validFrom", "2026-13-01"),
        ("validUntil", "0000-01-01"),
    ] {
        let patched_sidecar =
            sidecar.replacen(matched, &format!("\"{field}\":\"{bad_date}\",{matched}"), 1);
        let err = evaluate_kar_v5(&image, &patched_sidecar, &proposition, &base_plan)
            .expect_err(&format!("binding.{field}={bad_date} must fail graph validation"));
        assert_eq!(
            err.code, "KAR_GRAPH_INVALID",
            "binding.{field}={bad_date} must fail with KAR_GRAPH_INVALID, got {}: {}",
            err.code, err.message
        );
    }

    // Valid leap-year binding dates pass graph date validation and evaluate normally.
    let valid_leap_sidecar = sidecar.replacen(
        matched,
        &format!("\"validFrom\":\"2024-02-29\",\"validUntil\":\"2026-12-31\",{matched}"),
        1,
    );
    let eval = evaluate_kar_v5(&image, &valid_leap_sidecar, &proposition, &base_plan)
        .expect("valid leap-year dates must pass graph date validation");
    assert_eq!(eval.status, "SATISFIED");
}
