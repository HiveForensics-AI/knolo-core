//! KITE replay only accepts worlds whose bounds core could have produced.
//! Core's `resolveKiteBounds` caps each bound at `KITE_BOUNDS` and requires at least 1.

use knolo_core_rust::{derive_kite_world, verify_kite_certificate, KiteDerivation};

const CAPS: [(&str, u64); 4] = [
    ("maxGraphNodes", 5000),
    ("maxVariants", 2048),
    ("maxCounterfactualChanges", 2),
    ("maxRetrievals", 64),
];

/// The `flip` world from `tests/fixtures/kite-v1/cases.json`, with its changes and bounds swapped in.
fn world(changes: usize, bounds: [(&str, u64); 4]) -> String {
    let changes = (0..changes)
        .map(|index| {
            let id = if index == 0 { "retract-exception".to_string() } else { format!("retract-exception-{index}") };
            format!("{{\"id\":\"{id}\",\"kind\":\"retract\",\"obligationId\":\"exception\"}}")
        })
        .collect::<Vec<_>>()
        .join(",");
    let bounds = bounds
        .iter()
        .map(|(key, value)| format!("\"{key}\":{value}"))
        .collect::<Vec<_>>()
        .join(",");
    format!(
        "{{\"format\":\"knolo-kite-world-1\",\"question\":\"Can contractor A access production?\",\"asOf\":null,\
\"stateRoot\":\"sha256-abababababababababababababababababababababababababababababababab\",\"semanticRoot\":null,\
\"obligations\":[{{\"id\":\"approval\",\"kind\":\"evidence\",\"met\":true,\"hitIds\":[\"hit-approval\"],\"sources\":[\"approval.md\"]}},\
{{\"id\":\"exception\",\"kind\":\"qualification\",\"met\":true,\"hitIds\":[\"hit-exception\"],\"sources\":[\"exception.md\"]}},\
{{\"id\":\"policy\",\"kind\":\"authority\",\"met\":false,\"hitIds\":[],\"sources\":[]}}],\
\"rules\":{{\"format\":\"knolo-kite-rules-1\",\"proposition\":\"contractor access\",\"support\":[\"exception\"],\"oppose\":[\"policy\"],\
\"require\":[\"approval\"],\"conflicts\":[{{\"left\":\"exception\",\"right\":\"policy\"}}],\
\"completeness\":[{{\"id\":\"register\",\"collection\":\"approvals\",\"obligationId\":\"approval\"}}]}},\
\"completeness\":{{\"format\":\"knolo-kite-completeness-1\",\"declarations\":[{{\"id\":\"register\",\"collection\":\"approvals\",\"signed\":true}}]}},\
\"changes\":[{changes}],\"bounds\":{{{bounds}}}}}"
    )
}

fn with_bound(key: &str, value: u64) -> [(&'static str, u64); 4] {
    let mut bounds = CAPS;
    for item in bounds.iter_mut() {
        if item.0 == key {
            item.1 = value;
        }
    }
    bounds
}

fn json_string(value: &str) -> String {
    format!("\"{value}\"")
}

fn json_strings(values: &[String]) -> String {
    format!("[{}]", values.iter().map(|value| json_string(value)).collect::<Vec<_>>().join(","))
}

fn json_optional(value: Option<&str>) -> String {
    value.map(json_string).unwrap_or_else(|| "null".into())
}

/// The certificate core would issue for this derivation.
fn certificate(derived: &KiteDerivation) -> String {
    format!(
        "{{\"agrees\":{},\"asOf\":{},\"baseWorld\":{},\"counterfactualChanges\":{},\"format\":\"knolo-kite-certificate-1\",\
\"invarianceRoot\":{},\"met\":{},\"negativeCollections\":{},\"obligationIds\":{},\"question\":{},\"semanticRoot\":{},\
\"sourcePartitions\":{},\"stateRoot\":{},\"unmet\":{},\"variantsChecked\":{},\"verdict\":{},\"witness\":{},\"worldsChecked\":{}}}",
        derived.agrees,
        json_optional(derived.as_of.as_deref()),
        json_optional(derived.base_world.as_deref()),
        derived.counterfactual_changes,
        json_optional(derived.invariance_root.as_deref()),
        json_strings(&derived.met),
        json_strings(&derived.negative_collections),
        json_strings(&derived.obligation_ids),
        json_string(&derived.question),
        json_optional(derived.semantic_root.as_deref()),
        json_strings(&derived.source_partitions),
        json_string(&derived.state_root),
        json_strings(&derived.unmet),
        derived.variants_checked,
        json_string(&derived.verdict),
        derived.witness.as_ref().map(|ids| json_strings(ids)).unwrap_or_else(|| "null".into()),
        derived.worlds_checked,
    )
}

#[test]
fn bounds_at_the_caps_still_derive_and_replay() {
    let text = world(1, CAPS);
    let derived = derive_kite_world(&text).expect("a world at the core caps should derive");
    assert_eq!(derived.verdict, "SUPPORTED_OPEN_WORLD");
    assert_eq!(derived.worlds_checked, 2);
    let verified = verify_kite_certificate(&text, &certificate(&derived));
    assert!(verified.ok, "{}", verified.message);
}

#[test]
fn bounds_of_one_still_derive() {
    let text = world(1, [("maxGraphNodes", 1), ("maxVariants", 2), ("maxCounterfactualChanges", 1), ("maxRetrievals", 1)]);
    let derived = derive_kite_world(&text).expect("bounds of 1 are inside the core range");
    assert_eq!(derived.worlds_checked, 2);
    assert!(verify_kite_certificate(&text, &certificate(&derived)).ok);
}

#[test]
fn each_bound_outside_one_to_cap_is_rejected() {
    // cap + 1 covers small lifts too: maxCounterfactualChanges 3 is a world core never emits.
    for (key, cap) in CAPS {
        for value in [0, cap + 1] {
            let text = world(1, with_bound(key, value));
            let error = derive_kite_world(&text).expect_err(&format!("{key}={value} should be rejected"));
            assert_eq!(error, format!("{key} must be an integer from 1 to {cap}"));
            let replay = verify_kite_certificate(&text, "{}");
            assert!(!replay.ok);
            assert_eq!(replay.code, "KITE_CERTIFICATE_MISMATCH");
            assert_eq!(replay.message, error);
        }
    }
}

#[test]
fn exponential_world_is_rejected_before_enumeration() {
    // 16 changes with every subset allowed would enumerate 65,536 worlds.
    let text = world(16, [("maxGraphNodes", 5000), ("maxVariants", 1 << 16), ("maxCounterfactualChanges", 16), ("maxRetrievals", 64)]);
    let error = derive_kite_world(&text).expect_err("uncapped bounds should not reach the variant search");
    assert_eq!(error, "maxVariants must be an integer from 1 to 2048");
    assert!(!verify_kite_certificate(&text, "{}").ok);
}
