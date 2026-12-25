use knolo_core_rust::{mount_pack_from_bytes, query, QueryOptions};

fn push_section(out: &mut Vec<u8>, bytes: &[u8]) {
    out.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
    out.extend_from_slice(bytes);
}

/// Three blocks: "cold brew", "cold milk cold" and "warm cold", with postings
/// like the published versions wrote them. Before pack version 3 block ids are
/// stored as they are, later plus one. Versions before 3.2.4 also store
/// positions as they are.
fn build_pack_bytes(version: u32, raw_positions: bool) -> Vec<u8> {
    let lists: [(u32, &[(u32, &[u32])]); 4] = [
        (1, &[(0, &[0]), (1, &[0, 2]), (2, &[1])]),
        (2, &[(0, &[1])]),
        (3, &[(1, &[1])]),
        (4, &[(2, &[0])]),
    ];
    let mut postings: Vec<u32> = Vec::new();
    for (term, blocks) in lists {
        postings.push(term);
        for (block, positions) in blocks {
            postings.push(if version >= 3 { block + 1 } else { *block });
            postings.extend(positions.iter().map(|p| if raw_positions { *p } else { p + 1 }));
            postings.push(0);
        }
        postings.push(0);
    }
    let meta = format!("{{\"version\":{version},\"stats\":{{\"docs\":3,\"blocks\":3,\"terms\":4}}}}");
    let mut out = Vec::new();
    push_section(&mut out, meta.as_bytes());
    push_section(&mut out, br#"[["cold",1],["brew",2],["milk",3],["warm",4]]"#);
    out.extend_from_slice(&(postings.len() as u32).to_le_bytes());
    for p in postings {
        out.extend_from_slice(&p.to_le_bytes());
    }
    let blocks: &[u8] = if version == 1 {
        br#"["cold brew","cold milk cold","warm cold"]"#
    } else {
        br#"[{"text":"cold brew"},{"text":"cold milk cold"},{"text":"warm cold"}]"#
    };
    push_section(&mut out, blocks);
    out
}

fn search(bytes: &[u8], word: &str) -> Vec<(usize, f64)> {
    let pack = mount_pack_from_bytes(bytes).expect("mount should succeed");
    let mut hits = query(&pack, word, QueryOptions { top_k: 5, ..Default::default() })
        .into_iter()
        .map(|hit| (hit.block_id, hit.score))
        .collect::<Vec<_>>();
    hits.sort_by_key(|hit| hit.0);
    hits
}

#[test]
fn finds_every_word_in_packs_written_before_3_2_4() {
    let current = build_pack_bytes(3, false);
    for (word, blocks) in [("cold", vec![0, 1, 2]), ("brew", vec![0]), ("milk", vec![1]), ("warm", vec![2])] {
        let expected = search(&current, word);
        assert_eq!(expected.iter().map(|hit| hit.0).collect::<Vec<_>>(), blocks);
        for version in [1, 2, 3] {
            assert_eq!(search(&build_pack_bytes(version, true), word), expected, "{word} in version {version}");
        }
    }
}
