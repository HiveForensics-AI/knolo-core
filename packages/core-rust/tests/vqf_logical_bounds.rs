//! VQF-1 decoding stays within the logical payload length its envelope declares.
//! Records may legally reuse one blob or digest many times, so the logical payload
//! can be far larger than the body. Core caps it at 512 MiB and checks the length.

use knolo_core_rust::{inspect_vqf_envelope, mount_knowledge_image};
use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

struct PeakAllocator;

static CURRENT: AtomicUsize = AtomicUsize::new(0);
static PEAK: AtomicUsize = AtomicUsize::new(0);
static SERIAL: Mutex<()> = Mutex::new(());

unsafe impl GlobalAlloc for PeakAllocator {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let pointer = System.alloc(layout);
        if !pointer.is_null() {
            let now = CURRENT.fetch_add(layout.size(), Ordering::SeqCst) + layout.size();
            PEAK.fetch_max(now, Ordering::SeqCst);
        }
        pointer
    }

    unsafe fn dealloc(&self, pointer: *mut u8, layout: Layout) {
        System.dealloc(pointer, layout);
        CURRENT.fetch_sub(layout.size(), Ordering::SeqCst);
    }
}

#[global_allocator]
static ALLOCATOR: PeakAllocator = PeakAllocator;

/// Bytes allocated above the starting level while `run` executes.
fn peak_growth<T>(run: impl FnOnce() -> T) -> (T, usize) {
    let start = CURRENT.load(Ordering::SeqCst);
    PEAK.store(start, Ordering::SeqCst);
    let value = run();
    (value, PEAK.load(Ordering::SeqCst).saturating_sub(start))
}

const MIB: usize = 1024 * 1024;
const OBJECT_FIXTURE: &str = include_str!("../../../conformance/vqf1/required-object-vqf.fixture.base64");
const EVENT_FIXTURE: &str = include_str!("../../../conformance/vqf1/required-event-vqf.fixture.base64");

#[test]
fn honest_vqf_fixtures_still_mount() {
    let _serial = SERIAL.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    assert_eq!(mount_knowledge_image(&decode_base64(OBJECT_FIXTURE)).expect("object fixture").objects.len(), 40);
    assert_eq!(mount_knowledge_image(&decode_base64(EVENT_FIXTURE)).expect("event fixture").events.len(), 2);
}

#[test]
fn declared_logical_length_over_512_mib_is_rejected() {
    let _serial = SERIAL.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let image = decode_base64(OBJECT_FIXTURE);
    let (offset, _, length) = segment(&image, 1);
    let mut payload = image[offset + 48..offset + length].to_vec();
    payload[8..16].copy_from_slice(&(512u64 * 1024 * 1024).to_le_bytes());
    assert!(inspect_vqf_envelope(&payload, 1).is_ok(), "512 MiB is the limit itself");
    payload[8..16].copy_from_slice(&(512u64 * 1024 * 1024 + 1).to_le_bytes());
    assert!(inspect_vqf_envelope(&payload, 1).is_err());
    payload[8..16].copy_from_slice(&u64::MAX.to_le_bytes());
    assert!(inspect_vqf_envelope(&payload, 1).is_err());
}

#[test]
fn declared_logical_length_must_match_the_decoded_payload() {
    let _serial = SERIAL.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    for kind in [1u8, 2] {
        let image = decode_base64(if kind == 1 { OBJECT_FIXTURE } else { EVENT_FIXTURE });
        let (offset, _, _) = segment(&image, kind);
        let field = offset + 48 + 8;
        let declared = u64::from_le_bytes(image[field..field + 8].try_into().unwrap());
        for wrong in [declared - 1, declared + 1, 1] {
            let mut mutated = image.clone();
            mutated[field..field + 8].copy_from_slice(&wrong.to_le_bytes());
            assert!(mount_knowledge_image(&mutated).is_err(), "kind {kind} declared {wrong} for {declared} bytes");
        }
    }
}

#[test]
fn reused_blob_records_stop_at_the_declared_length() {
    let _serial = SERIAL.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    // 128 records share one 256 KiB blob: a 256 KiB body that expands to 32 MiB.
    let blob = vec![b'A'; 256 * 1024];
    let image = replace_segment(&decode_base64(OBJECT_FIXTURE), 1, &object_envelope(&blob, 128, 4096));
    let (result, peak) = peak_growth(|| mount_knowledge_image(&image).map(|_| ()));
    assert!(peak < 4 * MIB, "decoding allocated {} MiB for a 4 KiB declared payload", peak / MIB);
    let error = result.expect_err("the bomb cannot mount").to_string();
    assert!(error.contains("declared logical length"), "{error}");
}

#[test]
fn event_parent_ordinals_stop_at_the_declared_length() {
    let _serial = SERIAL.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    // Each one-byte parent ordinal expands to a 71-byte digest string.
    let image = replace_segment(&decode_base64(EVENT_FIXTURE), 2, &event_envelope(200_000, 4096));
    let (result, peak) = peak_growth(|| mount_knowledge_image(&image).map(|_| ()));
    assert!(peak < 4 * MIB, "decoding allocated {} MiB for a 4 KiB declared payload", peak / MIB);
    let error = result.expect_err("the bomb cannot mount").to_string();
    assert!(error.contains("declared logical length"), "{error}");
}

fn object_envelope(blob: &[u8], records: usize, logical_length: u64) -> Vec<u8> {
    let kind = b"note";
    let mut identity = vec![0xa3, 0x65];
    identity.extend_from_slice(b"bytes");
    identity.push(0x5a);
    identity.extend_from_slice(&(blob.len() as u32).to_be_bytes());
    identity.extend_from_slice(blob);
    identity.push(0x64);
    identity.extend_from_slice(b"kind");
    identity.push(0x60 | kind.len() as u8);
    identity.extend_from_slice(kind);
    identity.push(0x64);
    identity.extend_from_slice(b"meta");
    identity.push(0xa0);
    let id = domain_digest("object", &identity);

    let mut body = vec![1, 0];
    let mut digests = uvarint(1);
    digests.extend_from_slice(&id);
    field(&mut body, &digests);
    let mut strings = uvarint(1);
    field(&mut strings, kind);
    field(&mut body, &strings);
    body.extend(uvarint(1));
    field(&mut body, blob);
    body.extend(uvarint(records as u64));
    for _ in 0..records {
        // id ordinal 0, kind string ordinal 0, whole blob 0, empty meta, empty extensions
        body.extend_from_slice(&[0, 1, 0, 0, 0, 1, 0xa0, 1, 0xa0]);
    }
    envelope(1, &body, logical_length)
}

fn event_envelope(parents: usize, logical_length: u64) -> Vec<u8> {
    let mut body = vec![1, 0];
    let mut digests = uvarint(1);
    digests.extend_from_slice(&[7u8; 32]);
    field(&mut body, &digests);
    field(&mut body, &uvarint(0));
    body.extend(uvarint(1));
    body.extend_from_slice(&[1, 0, 0]);
    body.extend(uvarint(parents as u64));
    body.extend(std::iter::repeat(0u8).take(parents));
    // inline actor "a", counter 1, inline kind "k", target 0, payload 0, empty provenance and extensions
    body.extend_from_slice(&[0, 1, b'a', 1, 0, 1, b'k', 0, 0, 1, 0xa0, 1, 0xa0]);
    envelope(2, &body, logical_length)
}

fn envelope(codec: u8, body: &[u8], logical_length: u64) -> Vec<u8> {
    let mut out = b"VQF1".to_vec();
    out.extend_from_slice(&[1, codec, 0, 0]);
    out.extend_from_slice(&logical_length.to_le_bytes());
    out.extend_from_slice(&(body.len() as u64).to_le_bytes());
    out.extend_from_slice(&domain_digest("vqf-physical", body));
    out.extend_from_slice(body);
    out
}

fn uvarint(mut value: u64) -> Vec<u8> {
    let mut out = Vec::new();
    loop {
        let byte = (value & 0x7f) as u8;
        value >>= 7;
        if value == 0 {
            out.push(byte);
            return out;
        }
        out.push(byte | 0x80);
    }
}

fn field(out: &mut Vec<u8>, raw: &[u8]) {
    out.extend(uvarint(raw.len() as u64));
    out.extend_from_slice(raw);
}

/// (offset, kind, total length) of the first segment of `kind`.
fn segment(image: &[u8], kind: u8) -> (usize, u8, usize) {
    let mut offset = 16 + 128 * 2;
    while offset < image.len() {
        let length = 48 + u64::from_le_bytes(image[offset + 8..offset + 16].try_into().unwrap()) as usize;
        if image[offset + 4] == kind {
            return (offset, kind, length);
        }
        offset += length;
    }
    panic!("segment {kind} not found");
}

/// Swap a flagged segment's payload, keep its logical digest, and repoint both superblocks.
fn replace_segment(image: &[u8], kind: u8, payload: &[u8]) -> Vec<u8> {
    let (offset, _, length) = segment(image, kind);
    let mut out = image[..offset + 8].to_vec();
    out.extend_from_slice(&(payload.len() as u64).to_le_bytes());
    out.extend_from_slice(&image[offset + 16..offset + 48]);
    out.extend_from_slice(payload);
    out.extend_from_slice(&image[offset + length..]);
    let shift = out.len() as i64 - image.len() as i64;
    for slot in [16usize, 16 + 128] {
        let commit_offset = u64::from_le_bytes(out[slot + 16..slot + 24].try_into().unwrap());
        if commit_offset as usize > offset {
            out[slot + 16..slot + 24].copy_from_slice(&((commit_offset as i64 + shift) as u64).to_le_bytes());
        }
        let digest = domain_digest("superblock", &out[slot..slot + 96]);
        out[slot + 96..slot + 128].copy_from_slice(&digest);
    }
    out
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
