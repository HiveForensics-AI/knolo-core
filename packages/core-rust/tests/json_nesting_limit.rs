//! KAR and KITE parse caller-supplied JSON with a recursive parser.
//! Deep nesting must come back as an error. A stack overflow aborts the whole process.

use knolo_core_rust::{derive_kite_world, evaluate_kar_v5, verify_kite_certificate};

const LIMIT: usize = 256;
const HOSTILE: usize = 100_000;

fn arrays(depth: usize) -> String {
    "[".repeat(depth) + &"]".repeat(depth)
}

fn objects(depth: usize) -> String {
    "{\"a\":".repeat(depth) + "null" + &"}".repeat(depth)
}

/// A replayable world, so a failed replay can only come from the certificate.
const WORLD: &str = "{\"format\":\"knolo-kite-world-1\",\"question\":\"q\",\"asOf\":null,\
\"stateRoot\":\"sha256-abababababababababababababababababababababababababababababababab\",\"semanticRoot\":null,\
\"obligations\":[{\"id\":\"o\",\"kind\":\"evidence\",\"met\":true,\"hitIds\":[],\"sources\":[]}],\
\"rules\":{\"format\":\"knolo-kite-rules-1\",\"proposition\":\"p\",\"support\":[\"o\"],\"oppose\":[],\"require\":[],\"conflicts\":[],\"completeness\":[]},\
\"completeness\":{\"format\":\"knolo-kite-completeness-1\",\"declarations\":[]},\"changes\":[],\
\"bounds\":{\"maxGraphNodes\":5000,\"maxVariants\":2048,\"maxCounterfactualChanges\":2,\"maxRetrievals\":64}}";

#[test]
fn deeply_nested_kite_certificate_is_rejected() {
    assert!(derive_kite_world(WORLD).is_ok());
    for certificate in [arrays(HOSTILE), objects(HOSTILE)] {
        let verdict = verify_kite_certificate(WORLD, &certificate);
        assert!(!verdict.ok);
        assert_eq!(verdict.code, "KITE_CERTIFICATE_MISMATCH");
        assert_eq!(verdict.message, "JSON nesting exceeds the depth limit");
    }
}

#[test]
fn deeply_nested_kite_world_is_rejected() {
    for world in [arrays(HOSTILE), objects(HOSTILE)] {
        assert_eq!(derive_kite_world(&world).unwrap_err(), "JSON nesting exceeds the depth limit");
        assert!(!verify_kite_certificate(&world, "{}").ok);
    }
}

#[test]
fn deeply_nested_kar_inputs_are_rejected() {
    let image = decode_base64(include_str!("../../../conformance/v5/knowledge-image-v5.fixture.base64"));
    let sidecar = evaluate_kar_v5(&image, &arrays(HOSTILE), "p", "{}").unwrap_err();
    assert_eq!(sidecar.code, "KAR_SIDECAR_INVALID");
    assert_eq!(sidecar.message, "JSON nesting exceeds the depth limit");
    let plan = evaluate_kar_v5(&image, "{}", "p", &objects(HOSTILE)).unwrap_err();
    assert_eq!(plan.code, "KAR_PLAN_INVALID");
    assert_eq!(plan.message, "JSON nesting exceeds the depth limit");
}

#[test]
fn nesting_up_to_the_limit_still_parses() {
    // At the limit the parser succeeds and the shape check rejects the value instead.
    for (at, past) in [(arrays(LIMIT), arrays(LIMIT + 1)), (objects(LIMIT), objects(LIMIT + 1))] {
        assert_ne!(verify_kite_certificate(WORLD, &at).message, "JSON nesting exceeds the depth limit");
        assert_eq!(verify_kite_certificate(WORLD, &past).message, "JSON nesting exceeds the depth limit");
    }
}

fn decode_base64(value: &str) -> Vec<u8> {
    let mut output = Vec::new();
    let mut accumulator = 0u32;
    let mut bits = 0u8;
    for byte in value.bytes().filter(|byte| !byte.is_ascii_whitespace()) {
        if byte == b'=' {
            break;
        }
        let digit = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => continue,
        } as u32;
        accumulator = (accumulator << 6) | digit;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            output.push((accumulator >> bits) as u8);
            accumulator &= (1u32 << bits) - 1;
        }
    }
    output
}
