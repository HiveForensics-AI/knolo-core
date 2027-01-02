//! The ids in KITE rules have to name obligations of the world.
//! `conformance/kite/v1/rule-references.json` also runs against the TypeScript
//! `parseKiteRules`.

use knolo_core_rust::{derive_kite_world, verify_kite_certificate};

// The JSON reader of the crate is private, and only its digest needs `sha256`.
#[path = "../src/kar/json.rs"]
#[allow(dead_code)]
mod json;
use json::{parse_json, stringify, Json};
#[allow(dead_code)]
fn sha256(_: &[u8]) -> [u8; 32] {
    unreachable!("no test here takes a digest")
}

const VECTORS: &str = include_str!("../../../conformance/kite/v1/rule-references.json");
const FIXTURES: &str = include_str!("fixtures/kite-v1/cases.json");

#[test]
fn shared_rule_reference_vectors_match() {
    let vectors = parse_json(VECTORS).unwrap();
    let base = vectors.get("rules").unwrap();
    for case in items(&vectors, "cases") {
        let name = case.get("name").and_then(Json::as_str).unwrap();
        let mut rules = base.clone();
        for (key, value) in entries(case.get("replace").unwrap()) {
            set(&mut rules, key, value.clone());
        }
        let mut world = world();
        set(&mut world, "rules", rules);
        set_declarations(&mut world);
        let derived = derive_kite_world(&stringify(&world));
        let valid = matches!(case.get("valid"), Some(Json::Bool(true)));
        assert_eq!(derived.is_ok(), valid, "{name}: {derived:?}");
    }
}

#[test]
fn a_misspelt_opposing_id_cannot_turn_a_conflict_into_a_warrant() {
    let world = stringify(&world());
    assert_eq!(derive_kite_world(&world).unwrap().verdict, "CONFLICTED");

    let misspelt = world
        .replace(r#""oppose":["policy"]"#, r#""oppose":["polcy"]"#)
        .replace(r#""right":"policy""#, r#""right":"polcy""#);
    assert_ne!(misspelt, world);
    let error = derive_kite_world(&misspelt).map(|derived| derived.verdict).unwrap_err();
    assert_eq!(error, "a rule id must name an obligation in the world");
    assert!(!verify_kite_certificate(&misspelt, "{}").ok);
}

/// A world of the shared fixtures in which every obligation is met.
fn world() -> Json {
    let fixtures = parse_json(FIXTURES).unwrap();
    let case = items(&fixtures, "cases")
        .iter()
        .find(|case| case.get("id").and_then(Json::as_str) == Some("conflict"))
        .expect("conflict case");
    case.get("world").unwrap().clone()
}

/// The rules of the vectors have no completeness rule to declare.
fn set_declarations(world: &mut Json) {
    let mut completeness = world.get("completeness").unwrap().clone();
    set(&mut completeness, "declarations", Json::Array(Vec::new()));
    set(world, "completeness", completeness);
}

fn set(target: &mut Json, key: &str, value: Json) {
    match target {
        Json::Object(entries) => match entries.iter_mut().find(|(name, _)| name == key) {
            Some(entry) => entry.1 = value,
            None => panic!("no field {key}"),
        },
        _ => panic!("expected an object"),
    }
}

fn entries(value: &Json) -> &[(String, Json)] {
    match value {
        Json::Object(entries) => entries,
        _ => panic!("expected an object"),
    }
}

fn items<'a>(value: &'a Json, key: &str) -> &'a [Json] {
    match value.get(key) {
        Some(Json::Array(items)) => items,
        _ => panic!("{key} must be an array"),
    }
}
