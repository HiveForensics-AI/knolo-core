//! Cross-runtime parity regressions for KITE UTF-16 code-unit sorting.
//!
//! TypeScript `@knolo/core/kite` orders `obligationIds`, `sourcePartitions`,
//! `negativeCollections`, and the `obligations` / `sources` arrays hashed into
//! `invarianceRoot` using JavaScript's UTF-16 code-unit comparison.
//! Supplementary-plane scalars (`U+1F600` -> `0xD83D 0xDE00`) sort BEFORE
//! high-BMP scalars (`U+FF01` -> `0xFF01`) in UTF-16, whereas UTF-8 byte order
//! places `0xEF` (`U+FF01`) before `0xF0` (`U+1F600`).

use knolo_core_rust::{derive_kite_world, verify_kite_certificate};

const NON_BMP: &str = "\u{1F600}";
const HI_BMP: &str = "\u{FF01}";
const TS_INVARIANCE_ROOT: &str =
    "sha256-e7a6135156c88ba161ff63ba98aac6795facd0d6f38ba94b76df197d19ccfad4";
const STATE_ROOT: &str =
    "sha256-abababababababababababababababababababababababababababababababab";

fn utf16_parity_world_json() -> String {
    format!(
        r#"{{
          "format": "knolo-kite-world-1",
          "question": "Does UTF-16 ordering govern KITE invariance?",
          "asOf": "2026-06-01",
          "stateRoot": "{STATE_ROOT}",
          "semanticRoot": null,
          "obligations": [
            {{"id": "{HI_BMP}", "kind": "evidence", "met": true, "hitIds": ["h1"], "sources": ["{HI_BMP}", "{NON_BMP}"]}},
            {{"id": "{NON_BMP}", "kind": "evidence", "met": true, "hitIds": ["h2"], "sources": ["{NON_BMP}", "{HI_BMP}"]}}
          ],
          "rules": {{
            "format": "knolo-kite-rules-1",
            "proposition": "utf16-order",
            "support": ["{HI_BMP}", "{NON_BMP}"],
            "oppose": [],
            "require": ["{HI_BMP}", "{NON_BMP}"],
            "conflicts": [],
            "completeness": [
              {{"id": "c1", "collection": "{HI_BMP}", "obligationId": "{HI_BMP}"}},
              {{"id": "c2", "collection": "{NON_BMP}", "obligationId": "{NON_BMP}"}}
            ]
          }},
          "completeness": {{
            "format": "knolo-kite-completeness-1",
            "declarations": [
              {{"id": "c1", "collection": "{HI_BMP}", "signed": true}},
              {{"id": "c2", "collection": "{NON_BMP}", "signed": true}}
            ]
          }},
          "changes": [],
          "bounds": {{
            "maxGraphNodes": 8,
            "maxVariants": 8,
            "maxCounterfactualChanges": 2,
            "maxRetrievals": 8
          }}
        }}"#
    )
}

#[test]
fn derive_and_verify_kite_world_match_typescript_utf16_order_and_invariance_root() {
    let world_json = utf16_parity_world_json();
    let derived = derive_kite_world(&world_json).expect("derive KITE world");

    let expected_order = vec![NON_BMP.to_string(), HI_BMP.to_string()];
    assert_eq!(derived.verdict, "WARRANTED_IN_SCOPE");
    assert_eq!(
        derived.obligation_ids, expected_order,
        "obligationIds must use UTF-16 code-unit order"
    );
    assert_eq!(
        derived.source_partitions, expected_order,
        "sourcePartitions must use UTF-16 code-unit order"
    );
    assert_eq!(
        derived.negative_collections, expected_order,
        "negativeCollections must use UTF-16 code-unit order"
    );
    assert_eq!(
        derived.invariance_root.as_deref(),
        Some(TS_INVARIANCE_ROOT),
        "invarianceRoot must match TypeScript @knolo/core/kite"
    );

    // Replay a certificate generated with TypeScript UTF-16 ordering and root.
    let ts_certificate = format!(
        r#"{{
          "agrees": true,
          "asOf": "2026-06-01",
          "baseWorld": "SUPPORTED_CLOSED",
          "counterfactualChanges": 0,
          "format": "knolo-kite-certificate-1",
          "invarianceRoot": "{TS_INVARIANCE_ROOT}",
          "met": ["{HI_BMP}", "{NON_BMP}"],
          "negativeCollections": ["{NON_BMP}", "{HI_BMP}"],
          "obligationIds": ["{NON_BMP}", "{HI_BMP}"],
          "question": "Does UTF-16 ordering govern KITE invariance?",
          "semanticRoot": null,
          "sourcePartitions": ["{NON_BMP}", "{HI_BMP}"],
          "stateRoot": "{STATE_ROOT}",
          "unmet": [],
          "variantsChecked": 1,
          "verdict": "WARRANTED_IN_SCOPE",
          "witness": null,
          "worldsChecked": 1
        }}"#
    );
    let verified = verify_kite_certificate(&world_json, &ts_certificate);
    assert!(
        verified.ok,
        "TypeScript certificate replay must succeed: {} {}",
        verified.code, verified.message
    );
}
