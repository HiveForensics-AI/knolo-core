//! V4 packs. `conformance/packs/emit-v4-containers.mjs` writes the containers
//! and records what the TypeScript runtime makes of each one.

use std::fs;
use std::path::PathBuf;

use knolo_core_rust::{
    migrate_v4_to_v5, mount_pack_from_bytes, query, KnoloError, Pack, QueryOptions,
};

#[allow(dead_code)]
#[path = "../src/pack_json.rs"]
mod pack_json;
use pack_json::PackJson;

#[test]
fn a_v4_pack_mounts_with_the_content_typescript_reads() {
    let cases = containers("mounted");
    assert_eq!(cases.len(), 15);
    for (name, bytes, expected) in cases {
        let pack = mount_pack_from_bytes(&bytes)
            .unwrap_or_else(|error| panic!("{name}: {error}"));
        assert_eq!(pack.meta.version, 4, "{name}");
        assert_eq!(content(&pack), expected, "{name}");
    }
}

#[test]
fn a_v4_pack_typescript_refuses_does_not_mount() {
    let cases = containers("refused");
    assert_eq!(cases.len(), 52);
    let accepted: Vec<_> = cases
        .iter()
        .filter(|(_, bytes, _)| mount_pack_from_bytes(bytes).is_ok())
        .map(|(name, ..)| name)
        .collect();
    assert!(accepted.is_empty(), "mounted {accepted:#?}");
}

#[test]
fn a_v4_pack_typescript_refuses_does_not_migrate() {
    let accepted: Vec<_> = containers("refused")
        .into_iter()
        .filter(|(_, bytes, _)| migrate_v4_to_v5(bytes).is_ok())
        .map(|(name, ..)| name)
        .collect();
    assert!(accepted.is_empty(), "migrated {accepted:#?}");
}

#[test]
fn a_v4_pack_finds_what_the_v3_pack_of_the_same_documents_finds() {
    let v3 = mount_pack_from_bytes(&read("standard-v3.knolo")).unwrap();
    let v4 = mount_pack_from_bytes(&read("verified-v4.knolo")).unwrap();
    assert_eq!((v3.meta.version, v4.meta.version), (3, 4));
    assert_eq!(content(&v4), content(&v3));

    let mut found = 0;
    for term in v3.lexicon.keys() {
        let (left, right) = (hits(&v3, term), hits(&v4, term));
        assert_eq!(right, left, "{term}");
        found += left.len();
    }
    assert!(found > 0);
}

fn hits(pack: &Pack, text: &str) -> Vec<(usize, f64, Option<String>)> {
    let options = QueryOptions { top_k: usize::MAX, ..Default::default() };
    let mut hits: Vec<_> = query(pack, text, options)
        .into_iter()
        .map(|hit| (hit.block_id, hit.score, hit.source))
        .collect();
    hits.sort_by_key(|hit| hit.0);
    hits
}

/// The mounted pack in the shape the vectors record.
fn content(pack: &Pack) -> PackJson {
    let number = |value: usize| PackJson::Number(value as f64);
    let text = |value: &String| PackJson::String(value.encode_utf16().collect());
    let optional = |values: &[Option<String>]| {
        PackJson::Array(
            values.iter().map(|value| value.as_ref().map_or(PackJson::Null, text)).collect(),
        )
    };
    let stats = &pack.meta.stats;
    let mut lexicon: Vec<_> = pack.lexicon.iter().collect();
    lexicon.sort_by_key(|(_, id)| **id);
    object([
        (
            "stats",
            object([
                ("docs", number(stats.docs)),
                ("blocks", number(stats.blocks)),
                ("terms", number(stats.terms)),
                ("avgBlockLen", stats.avg_block_len.map_or(PackJson::Null, PackJson::Number)),
            ]),
        ),
        (
            "lexicon",
            PackJson::object(
                lexicon
                    .into_iter()
                    .map(|(term, id)| (term.encode_utf16().collect(), number(*id as usize)))
                    .collect(),
            ),
        ),
        (
            "postings",
            PackJson::Array(pack.postings.iter().map(|item| number(*item as usize)).collect()),
        ),
        ("blocks", PackJson::Array(pack.blocks.iter().map(text).collect())),
        ("headings", optional(&pack.headings)),
        ("docIds", optional(&pack.doc_ids)),
        ("namespaces", optional(&pack.namespaces)),
        (
            "blockTokenLens",
            PackJson::Array(pack.block_token_lens.iter().copied().map(number).collect()),
        ),
    ])
}

fn object<const N: usize>(entries: [(&str, PackJson); N]) -> PackJson {
    PackJson::object(
        entries
            .into_iter()
            .map(|(key, value)| (key.encode_utf16().collect(), value))
            .collect(),
    )
}

/// The vectors with this outcome: name, pack and what TypeScript reports.
fn containers(outcome: &str) -> Vec<(String, Vec<u8>, PackJson)> {
    let vectors = String::from_utf8(read("v4-containers.json")).unwrap();
    let vectors = PackJson::parse(&vectors).unwrap();
    let cases = vectors.get("cases").and_then(PackJson::as_array).unwrap();
    cases
        .iter()
        .filter_map(|case| {
            let text = |key| case.get(key).and_then(PackJson::as_string).unwrap();
            Some((text("name"), decode_base64(&text("pack")), case.get(outcome)?.clone()))
        })
        .collect()
}

fn read(name: &str) -> Vec<u8> {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../conformance/packs");
    fs::read(root.join(name)).unwrap()
}

fn decode_base64(value: &str) -> Vec<u8> {
    const DIGITS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = Vec::new();
    let (mut buffer, mut bits) = (0u32, 0);
    for byte in value.bytes().filter(|byte| *byte != b'=') {
        let digit = DIGITS.iter().position(|item| *item == byte).unwrap() as u32;
        buffer = (buffer << 6) | digit;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buffer >> bits) as u8);
            buffer &= (1 << bits) - 1;
        }
    }
    out
}
