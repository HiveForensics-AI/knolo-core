use knolo_core_rust::{mount_pack_from_bytes, query, QueryOptions};

fn section(out: &mut Vec<u8>, bytes: &[u8]) {
    out.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
    out.extend_from_slice(bytes);
}

/// A version-3 pack whose lexicon/postings put `alpha` in block 0 and `beta` in block 1.
fn pack_with_blocks(blocks_json: &str) -> Vec<u8> {
    let mut out = Vec::new();
    section(&mut out, br#"{"version":3,"stats":{"docs":2,"blocks":2,"terms":2,"avgBlockLen":4}}"#);
    section(&mut out, br#"[["alpha",1],["beta",2]]"#);
    let postings: [u32; 10] = [1, 1, 2, 0, 0, 2, 2, 2, 0, 0];
    out.extend_from_slice(&(postings.len() as u32).to_le_bytes());
    for posting in postings {
        out.extend_from_slice(&posting.to_le_bytes());
    }
    section(&mut out, blocks_json.as_bytes());
    out
}

fn block(text: &str, doc_id: &str, namespace: &str) -> String {
    format!(r#"{{"text":"{text}","heading":null,"docId":"{doc_id}","namespace":"{namespace}","len":4}}"#)
}

fn assert_two_blocks(blocks_json: &str, first: &str, second: &str) {
    let pack = mount_pack_from_bytes(&pack_with_blocks(blocks_json)).expect("pack with braces inside block text should mount");
    assert_eq!(pack.blocks, vec![first.to_string(), second.to_string()]);
    assert_eq!(pack.doc_ids, vec![Some("a.md".to_string()), Some("b.md".to_string())]);
    assert_eq!(pack.namespaces, vec![Some("docs".to_string()), Some("guides".to_string())]);
    assert_eq!(pack.block_token_lens, vec![4, 4]);

    let hits = query(&pack, "beta", QueryOptions::default());
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].block_id, 1);
    assert_eq!(hits[0].text, second);
    assert_eq!(hits[0].source.as_deref(), Some("b.md"));
}

#[test]
fn block_text_with_an_unclosed_brace_keeps_every_block() {
    let first = "Call alpha() { then";
    let second = "the beta } closes it";
    assert_two_blocks(&format!("[{},{}]", block(first, "a.md", "docs"), block(second, "b.md", "guides")), first, second);
}

#[test]
fn block_text_with_a_closing_brace_first_keeps_every_block() {
    let first = "alpha } is literal";
    let second = "and beta { too";
    assert_two_blocks(&format!("[{},{}]", block(first, "a.md", "docs"), block(second, "b.md", "guides")), first, second);
}

#[test]
fn escaped_quote_before_a_brace_does_not_end_the_string() {
    let first = r#"alpha \" } quoted"#;
    let second = "plain beta block";
    let pack = mount_pack_from_bytes(&pack_with_blocks(&format!("[{},{}]", block(first, "a.md", "docs"), block(second, "b.md", "guides")))).expect("pack should mount");
    assert_eq!(pack.blocks.len(), 2);
    assert_eq!(pack.blocks[1], second);
    assert_eq!(pack.doc_ids[1].as_deref(), Some("b.md"));
}

#[test]
fn unbalanced_braces_in_a_single_block_pack_still_mount() {
    let mut out = Vec::new();
    section(&mut out, br#"{"version":3,"stats":{"docs":1,"blocks":1,"terms":1,"avgBlockLen":3}}"#);
    section(&mut out, br#"[["alpha",1]]"#);
    let postings: [u32; 5] = [1, 1, 1, 0, 0];
    out.extend_from_slice(&(postings.len() as u32).to_le_bytes());
    for posting in postings {
        out.extend_from_slice(&posting.to_le_bytes());
    }
    section(&mut out, br#"[{"text":"alpha { open","docId":"a.md","len":3}]"#);
    let pack = mount_pack_from_bytes(&out).expect("single block with an unclosed brace should mount");
    assert_eq!(pack.blocks, vec!["alpha { open".to_string()]);
    assert_eq!(query(&pack, "alpha", QueryOptions::default()).len(), 1);
}
