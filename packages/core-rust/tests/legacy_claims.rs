//! Claim graphs at the end of V1-V3 packs.
//! `conformance/packs/emit-legacy-claims.mjs` writes the packs and the images
//! the TypeScript runtime migrates them to.

use std::fs;
use std::path::PathBuf;

use knolo_core_rust::{migrate_v4_to_v5, mount_pack_from_bytes};

#[test]
fn migration_keeps_the_claim_graph_of_a_legacy_pack() {
    assert_migrates("legacy-v3-claims");
}

#[test]
fn migration_finds_the_claim_graph_after_a_semantic_section() {
    assert_migrates("legacy-v3-claims-after-semantic");
}

#[test]
fn migration_keeps_labels_outside_ascii() {
    assert_migrates("legacy-v3-claims-unicode-labels");
}

#[test]
fn migration_writes_the_claim_graph_in_the_order_typescript_does() {
    assert_migrates("legacy-v3-claims-without-index");
}

#[test]
fn mounting_exposes_the_stored_claim_graph() {
    let pack = mount_pack_from_bytes(&fixture("packs/legacy-v3-claims")).unwrap();
    let claims = pack.claims_json.expect("claim graph");
    assert!(claims.starts_with(r#"{"version":1,"nodes":[{"id":"n_"#));
}

#[test]
fn a_label_that_needs_unicode_rules_and_has_no_index_entry_is_an_error() {
    let graph = r#"{"version":1,"nodes":[{"id":"n","label":"Café"}],"edges":[]}"#;
    let pack = with_section(graph);
    assert!(mount_pack_from_bytes(&pack).is_ok());
    let error = migrate_v4_to_v5(&pack).err().expect("migration error").to_string();
    assert!(error.contains("claim index"), "{error}");

    let index = r#""index":{"labelToId":{"cafe":"n"}}"#;
    let graph = graph.replace("\"edges\":[]", &format!("\"edges\":[],{index}"));
    assert!(migrate_v4_to_v5(&with_section(&graph)).is_ok());
}

#[test]
fn an_index_that_does_not_settle_the_key_of_a_label_is_an_error() {
    for graph in [
        // Two nodes share the id, so either key may belong to either label.
        r#"{"version":1,"nodes":[{"id":"n","label":"Café"},{"id":"n","label":"x"}],"edges":[],"index":{"labelToId":{"cafe":"n","x":"n"}}}"#,
        // Two keys lead to the same node.
        r#"{"version":1,"nodes":[{"id":"n","label":"Café"}],"edges":[],"index":{"labelToId":{"cafe":"n","bar":"n"}}}"#,
    ] {
        let error = migrate_v4_to_v5(&with_section(graph)).err();
        let error = error.unwrap_or_else(|| panic!("accepted {graph}")).to_string();
        assert!(error.contains("claim index"), "{error}");
    }
}

#[test]
fn a_trailing_section_that_is_not_a_claim_graph_is_ignored() {
    let plain = migrate_v4_to_v5(&with_section("{}")).unwrap();
    for text in [
        "not json",
        "null",
        r#"{"version":2,"nodes":[],"edges":[]}"#,
        r#"{"version":1,"nodes":[{"id":"n"}],"edges":[]}"#,
        r#"{"version":1,"nodes":[{"id":"n","label":"x","props":{"a":1}}],"edges":[]}"#,
        r#"{"version":1,"nodes":[],"edges":[{"id":"e","from":"a","p":"p"}]}"#,
        r#"{"version":1,"nodes":[],"edges":[{"id":"e","from":"a","p":"p","to":"b","evidence":null}]}"#,
        r#"{"version":1,"nodes":[],"edges":[{"id":"e","from":"a","p":"p","to":"b","actor":null}]}"#,
        r#"{"version":1,"nodes":[],"edges":[{"id":"e","from":"a","p":"p","to":"b","ts":-0}]}"#,
        r#"{"version":1,"nodes":[],"edges":[{"id":"e","from":"a","p":"p","to":"b","ts":1e999}]}"#,
    ] {
        let pack = with_section(text);
        assert_eq!(mount_pack_from_bytes(&pack).unwrap().claims_json, None, "{text}");
        let migrated = migrate_v4_to_v5(&pack).unwrap();
        assert_eq!(migrated.mappings.len(), plain.mappings.len(), "{text}");
    }
}

/// A pack with one block that ends with the given JSON section.
fn with_section(section: &str) -> Vec<u8> {
    let mut pack = Vec::new();
    let mut push = |text: &str| {
        pack.extend_from_slice(&(text.len() as u32).to_le_bytes());
        pack.extend_from_slice(text.as_bytes());
    };
    push(r#"{"version":3,"stats":{"docs":1,"blocks":1,"terms":0}}"#);
    push("[]");
    push("");
    push(r#"[{"text":"x","len":1}]"#);
    push(section);
    pack
}

fn assert_migrates(name: &str) {
    let migrated = migrate_v4_to_v5(&fixture(&format!("packs/{name}")))
        .unwrap_or_else(|error| panic!("{name}: {error}"));
    assert!(
        migrated.image == fixture(&format!("v5/migrated-{name}")),
        "{name}: the image differs from the TypeScript migration"
    );
}

fn fixture(name: &str) -> Vec<u8> {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../conformance")
        .join(format!("{name}.fixture.base64"));
    decode_base64(&fs::read_to_string(path).expect("fixture"))
}

fn decode_base64(text: &str) -> Vec<u8> {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = Vec::new();
    let mut bits = 0u32;
    let mut count = 0;
    for byte in text.bytes().filter(|byte| !matches!(byte, b'\n' | b'=')) {
        let value = ALPHABET.iter().position(|item| *item == byte).expect("base64");
        bits = bits << 6 | value as u32;
        count += 6;
        if count >= 8 {
            count -= 8;
            out.push((bits >> count) as u8);
        }
    }
    out
}
