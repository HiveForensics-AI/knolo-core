//! Packs whose JSON is laid out differently from what `buildPack` writes.
//! `conformance/packs/emit-rewritten-json.mjs` writes the packs and the images
//! the TypeScript runtime migrates them to.

use std::fs;
use std::path::PathBuf;

use knolo_core_rust::{migrate_v4_to_v5, mount_pack_from_bytes, query, QueryOptions};

#[test]
fn a_registry_before_the_version_does_not_change_which_block_a_query_returns() {
    let pack = mount_pack_from_bytes(&fixture("packs/legacy-v3-agents-first")).unwrap();
    assert_eq!(pack.meta.version, 3);
    let sources = |text: &str| {
        query(&pack, text, QueryOptions::default())
            .into_iter()
            .map(|hit| hit.source.unwrap())
            .collect::<Vec<_>>()
    };
    assert_eq!(sources("alpha"), ["a"]);
    assert_eq!(sources("gamma"), ["b"]);
}

#[test]
fn legacy_pack_with_the_registry_first_migrates_like_typescript() {
    assert_migrates("legacy-v3-agents-first");
}

#[test]
fn legacy_pack_written_by_python_migrates_like_typescript() {
    assert_migrates("legacy-v3-python-json");
}

#[test]
fn v4_pack_written_by_python_migrates_like_typescript() {
    assert_migrates("v4-python-json");
}

#[test]
fn v4_directory_entries_may_name_the_section_last() {
    assert_migrates("v4-directory-name-last");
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
