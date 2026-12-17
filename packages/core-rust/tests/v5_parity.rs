use knolo_core_rust::{
    migrate_v4_to_v5, mount_knowledge_image, parse_knowledge_query_v5, CborValue,
};

fn build_minimal_v5_image() -> Vec<u8> {
    let meta = b"{\"version\":3,\"stats\":{\"docs\":1,\"blocks\":1,\"terms\":1,\"avgBlockLen\":1.0}}".to_vec();
    let lexicon = b"[[\"alpha\",1]]".to_vec();
    let postings: Vec<u32> = vec![1, 1, 1, 0, 0];
    let blocks = b"[{\"text\":\"alpha\",\"heading\":\"A\",\"docId\":\"a\",\"namespace\":\"docs\",\"len\":1}]".to_vec();

    let mut out = Vec::new();
    for section in [&meta, &lexicon] {
        out.extend_from_slice(&(section.len() as u32).to_le_bytes());
        out.extend_from_slice(section);
    }
    out.extend_from_slice(&(postings.len() as u32).to_le_bytes());
    for p in postings {
        out.extend_from_slice(&p.to_le_bytes());
    }
    out.extend_from_slice(&(blocks.len() as u32).to_le_bytes());
    out.extend_from_slice(&blocks);
    migrate_v4_to_v5(&out).expect("migrate v4 to v5").image
}

fn empty_optional_segment() -> [u8; 48] {
    // SHA-256("knolo:segment:v1\0")
    const EMPTY_SEGMENT_DIGEST: [u8; 32] = [
        0x87, 0xbf, 0x4a, 0x25, 0x38, 0x75, 0x56, 0xbb,
        0xb3, 0xf1, 0x5e, 0x50, 0xae, 0x06, 0x3e, 0x82,
        0x87, 0x06, 0x24, 0x36, 0xb1, 0xbd, 0x46, 0x33,
        0x63, 0x49, 0x7a, 0xe5, 0x00, 0x7d, 0xa9, 0x5d,
    ];
    let mut header = [0u8; 48];
    header[0..4].copy_from_slice(b"KSEG");
    header[4] = 128; // optional segment kind >= 128
    header[5] = 1;   // schema = 1
    header[16..48].copy_from_slice(&EMPTY_SEGMENT_DIGEST);
    header
}

#[test]
fn enforces_v5_max_segments_limit_like_core_and_python() {
    let base = build_minimal_v5_image();
    let base_img = mount_knowledge_image(&base).expect("base image mounts");
    assert_eq!(base_img.segments.len(), 3);

    let optional = empty_optional_segment();

    // Exactly 1024 segments (3 required + 1021 optional) must succeed.
    let mut at_limit = base.clone();
    for _ in 0..1021 {
        at_limit.extend_from_slice(&optional);
    }
    let mounted = mount_knowledge_image(&at_limit).expect("1024 segments should mount");
    assert_eq!(mounted.segments.len(), 1024);

    // 1025 segments must fail closed like @knolo/core (MAX_SEGMENTS = 1024) and core-python.
    let mut over_limit = at_limit;
    over_limit.extend_from_slice(&optional);
    let err = mount_knowledge_image(&over_limit)
        .expect_err("1025 segments must be rejected");
    assert!(
        err.to_string().contains("segment limit"),
        "unexpected error: {err}"
    );
}

#[test]
fn rejects_unsafe_eql_integer_literals_like_core_and_python() {
    // IEEE-754 safe integer boundaries must be accepted.
    let max_safe = parse_knowledge_query_v5("FROM chunk WHERE meta.n = 9007199254740991")
        .expect("MAX_SAFE_INTEGER should parse");
    assert_eq!(max_safe.filters[0].value, CborValue::UInt(9_007_199_254_740_991));

    let min_safe = parse_knowledge_query_v5("FROM chunk WHERE meta.n = -9007199254740991")
        .expect("MIN_SAFE_INTEGER should parse");
    assert_eq!(min_safe.filters[0].value, CborValue::NInt(-9_007_199_254_740_991));

    let neg_zero = parse_knowledge_query_v5("FROM chunk WHERE meta.n = -0")
        .expect("-0 should normalize to 0");
    assert_eq!(neg_zero.filters[0].value, CborValue::UInt(0));

    // Beyond IEEE-754 safe integer range must fail closed like @knolo/core and core-python.
    for expr in [
        "FROM chunk WHERE meta.n = 9007199254740992",
        "FROM chunk WHERE meta.n = -9007199254740992",
        "FROM chunk WHERE meta.n = 9223372036854775807",
        "FROM chunk WHERE meta.n = -9223372036854775808",
    ] {
        assert!(
            parse_knowledge_query_v5(expr).is_err(),
            "unsafe EQL integer literal was unexpectedly accepted: {expr}"
        );
    }
}
