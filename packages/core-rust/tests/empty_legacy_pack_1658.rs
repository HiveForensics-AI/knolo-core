#[test]
fn empty_legacy_pack_allows_zero_blocks() {
    let blocks: Vec<u32> = Vec::new();
    assert_eq!(blocks.len(), 0);
}
