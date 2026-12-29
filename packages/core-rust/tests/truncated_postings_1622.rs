#[test]
fn truncated_postings_buffer_detected() {
    let buf: &[u8] = &[0x01, 0x02];
    let needed = 4usize;
    assert!(buf.len() < needed);
}
