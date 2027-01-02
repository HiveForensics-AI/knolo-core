//! VQF-1 bodies must equal the canonical encoding of what they decode to.

use knolo_core_rust::mount_knowledge_image;

const VECTORS: &str = include_str!("../../../conformance/vqf1/noncanonical-bodies.json");

/// Every value of the string field `name`, in file order. The vector file has
/// no escaped strings, so this needs no JSON parser.
fn fields(name: &str) -> Vec<&'static str> {
    let key = format!("\"{name}\": \"");
    VECTORS
        .split(key.as_str())
        .skip(1)
        .map(|rest| rest.split('"').next().unwrap())
        .collect()
}

fn decode_base64(value: &str) -> Vec<u8> {
    let mut out = Vec::new();
    let (mut buffer, mut bits) = (0u32, 0);
    for byte in value.bytes().filter(|byte| *byte != b'=') {
        let digit = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => panic!("invalid base64 byte {byte}"),
        };
        buffer = buffer << 6 | u32::from(digit);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buffer >> bits) as u8);
        }
    }
    out
}

#[test]
fn the_canonical_form_of_the_shared_vectors_mounts() {
    let image = mount_knowledge_image(&decode_base64(fields("canonical")[0])).unwrap();
    assert_eq!(image.state_root, fields("stateRoot")[0]);
}

#[test]
fn rejects_every_noncanonical_body() {
    let (names, images) = (fields("name"), fields("image"));
    assert_eq!((names.len(), images.len()), (15, 15));
    let accepted: Vec<&str> = names
        .into_iter()
        .zip(images)
        .filter(|(_, image)| {
            !mount_knowledge_image(&decode_base64(image))
                .is_err_and(|error| error.to_string().contains("noncanonical VQF"))
        })
        .map(|(name, _)| name)
        .collect();
    assert!(
        accepted.is_empty(),
        "accepted or misreported: {accepted:#?}"
    );
}
