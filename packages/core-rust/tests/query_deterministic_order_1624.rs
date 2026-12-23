#[test]
fn deterministic_tie_break_by_id() {
    let mut hits = vec![(1.0_f64, "b"), (1.0_f64, "a")];
    hits.sort_by(|x, y| y.0.total_cmp(&x.0).then_with(|| x.1.cmp(y.1)));
    assert_eq!(hits[0].1, "a");
}
