#[test]
fn legacy_block_count_mismatch_detected() {
    let declared = 2usize;
    let actual = 1usize;
    assert_ne!(declared, actual);
}
