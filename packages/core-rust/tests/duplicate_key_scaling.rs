//! Duplicate-key detection in the V5 CBOR and KAR/KITE JSON decoders is linear.
//! A map or object with n distinct keys used to cost n^2/2 key comparisons, so a
//! few megabytes of input kept a verifier busy for minutes before any other check.

use knolo_core_rust::{derive_kite_world, mount_knowledge_image};
use std::time::{Duration, Instant};

const KEYS: usize = 200_000;
// Linear decoding takes well under a second even unoptimized. The old scan took minutes.
const BUDGET: Duration = Duration::from_secs(10);

fn cbor_head(major: u8, value: usize) -> Vec<u8> {
    match value {
        0..=23 => vec![(major << 5) | value as u8],
        24..=0xff => vec![(major << 5) | 24, value as u8],
        0x100..=0xffff => {
            let mut out = vec![(major << 5) | 25];
            out.extend_from_slice(&(value as u16).to_be_bytes());
            out
        }
        _ => {
            let mut out = vec![(major << 5) | 26];
            out.extend_from_slice(&(value as u32).to_be_bytes());
            out
        }
    }
}

fn cbor_map(keys: &[String]) -> Vec<u8> {
    let mut out = cbor_head(5, keys.len());
    for key in keys {
        out.extend(cbor_head(3, key.len()));
        out.extend_from_slice(key.as_bytes());
        out.push(0xf6);
    }
    out
}

fn segment(kind: u8, payload: &[u8]) -> Vec<u8> {
    let mut out = b"KSEG".to_vec();
    out.extend_from_slice(&[kind, 1, 0, 0]);
    out.extend_from_slice(&(payload.len() as u64).to_le_bytes());
    out.extend_from_slice(&domain_digest("segment", payload));
    out.extend_from_slice(payload);
    out
}

/// A V5 image whose commit segment is `commit`. The commit is decoded before it is checked.
fn image_with_commit(commit: &[u8]) -> Vec<u8> {
    let mut data = segment(1, &[0x80]);
    data.extend(segment(2, &[0x80]));
    let commit_offset = 16 + 128 * 2 + data.len();
    let commit = segment(3, commit);
    let mut superblock = b"KNLOSB1\0".to_vec();
    superblock.extend_from_slice(&1u64.to_le_bytes());
    superblock.extend_from_slice(&(commit_offset as u64).to_le_bytes());
    superblock.extend_from_slice(&(commit.len() as u64).to_le_bytes());
    superblock.extend_from_slice(&[0u8; 64]);
    let digest = domain_digest("superblock", &superblock);
    superblock.extend_from_slice(&digest);
    let mut out = b"KNLOV5\0\0".to_vec();
    out.extend_from_slice(&[5, 0, 0, 0, 128, 0, 0, 0]);
    out.extend(superblock);
    out.extend_from_slice(&[0u8; 128]);
    out.extend(data);
    out.extend(commit);
    out
}

/// Distinct keys in canonical (bytewise) order.
fn keys(count: usize) -> Vec<String> {
    let mut keys = (0..count).map(|index| format!("k{index}")).collect::<Vec<_>>();
    keys.sort();
    keys
}

#[test]
fn cbor_map_with_many_keys_decodes_in_linear_time() {
    let image = image_with_commit(&cbor_map(&keys(KEYS)));
    let started = Instant::now();
    let error = mount_knowledge_image(&image).expect_err("the map is not a commit").to_string();
    let elapsed = started.elapsed();
    assert!(elapsed < BUDGET, "a {} KiB commit map took {elapsed:?} to decode", image.len() / 1024);
    assert_eq!(error, "invalid pack: missing V5 field: version", "the whole map decoded first");
}

#[test]
fn cbor_duplicate_keys_are_still_rejected() {
    let mut map = keys(1000);
    map.push("k0".into());
    let error = mount_knowledge_image(&image_with_commit(&cbor_map(&map))).unwrap_err().to_string();
    assert_eq!(error, "invalid pack: duplicate V5 map key");
}

#[test]
fn json_object_with_many_keys_parses_in_linear_time() {
    let mut text = String::from("{");
    for (index, key) in keys(KEYS).iter().enumerate() {
        if index > 0 {
            text.push(',');
        }
        text.push_str(&format!("\"{key}\":0"));
    }
    text.push('}');
    let started = Instant::now();
    let error = derive_kite_world(&text).unwrap_err();
    let elapsed = started.elapsed();
    assert!(elapsed < BUDGET, "a {} KiB JSON object took {elapsed:?} to parse", text.len() / 1024);
    assert!(error.starts_with("fields must be"), "the whole object parsed first: {error}");
}

#[test]
fn json_duplicate_keys_are_still_rejected() {
    assert_eq!(derive_kite_world("{\"a\":1,\"b\":2,\"a\":3}").unwrap_err(), "duplicate JSON key");
    assert_eq!(derive_kite_world("[{\"x\":[{\"a\":1,\"a\":1}]}]").unwrap_err(), "duplicate JSON key");
}

fn domain_digest(domain: &str, payload: &[u8]) -> [u8; 32] {
    let mut input = format!("knolo:{domain}:v1\0").into_bytes();
    input.extend_from_slice(payload);
    sha256(&input)
}

fn sha256(input: &[u8]) -> [u8; 32] {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut data = input.to_vec();
    let bits = (data.len() as u64) * 8;
    data.push(0x80);
    while data.len() % 64 != 56 {
        data.push(0);
    }
    data.extend_from_slice(&bits.to_be_bytes());
    let mut h: [u32; 8] = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    for chunk in data.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes(chunk[i * 4..i * 4 + 4].try_into().unwrap());
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let mut v = h;
        for i in 0..64 {
            let s1 = v[4].rotate_right(6) ^ v[4].rotate_right(11) ^ v[4].rotate_right(25);
            let ch = (v[4] & v[5]) ^ (!v[4] & v[6]);
            let t1 = v[7].wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = v[0].rotate_right(2) ^ v[0].rotate_right(13) ^ v[0].rotate_right(22);
            let maj = (v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]);
            let t2 = s0.wrapping_add(maj);
            v = [t1.wrapping_add(t2), v[0], v[1], v[2], v[3].wrapping_add(t1), v[4], v[5], v[6]];
        }
        for i in 0..8 {
            h[i] = h[i].wrapping_add(v[i]);
        }
    }
    let mut out = [0u8; 32];
    for (i, value) in h.iter().enumerate() {
        out[i * 4..i * 4 + 4].copy_from_slice(&value.to_be_bytes());
    }
    out
}
