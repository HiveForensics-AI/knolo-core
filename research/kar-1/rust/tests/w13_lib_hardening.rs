use kar1_research::evaluate;
use serde_json::{json, Value};

fn make_image_and_graph(
    evidence: Vec<(&str, &str)>,
    bindings: Vec<Value>,
) -> (Value, Value) {
    let ev_rows: Vec<Value> = evidence
        .iter()
        .map(|(id, text)| json!({"id": id, "text": text}))
        .collect();
    let image = json!({"version": 1, "evidence": ev_rows});
    // Bootstrap knowledgeRoot from an invalid-plan evaluation of this image.
    let probe = evaluate(&image, &json!({}), &json!("a"), &json!({}));
    let kroot = probe["roots"]["knowledgeRoot"].as_str().unwrap().to_string();
    let graph = json!({
        "version": 1,
        "knowledgeRoot": kroot,
        "provenance": {"producer": "w13-test"},
        "nodes": [{"id": "anchor"}, {"id": "target"}],
        "relations": [{"id": "r1", "from": "anchor", "relation": "permits", "to": "target"}],
        "bindings": bindings,
    });
    (image, graph)
}

fn make_plan(
    profile: &str,
    cardinality: i64,
    reqs: Vec<&str>,
    max_visits: i64,
    as_of: &str,
) -> Value {
    json!({
        "version": 1,
        "anchor": {"mode": "supplied", "witness": [{"nodeId": "anchor"}]},
        "frontierMap": {"permits": "F_S"},
        "depth": 2,
        "cardinalityBound": cardinality,
        "coverageMode": "requirements",
        "requirements": {
            "F_S": reqs,
            "F_O": [],
            "F_Q": [],
            "F_T": [],
            "F_A": [],
        },
        "floors": {"F_S": "1", "F_O": "0", "F_Q": "0", "F_T": "0", "F_A": "0"},
        "profile": profile,
        "asOf": as_of,
        "minAuthority": null,
        "bounds": {
            "maxAnchorNodes": 16,
            "maxClosureNodes": 32,
            "maxClosureEdges": 32,
            "maxFrontierEvidence": 64,
            "maxRequirementsPerFrontier": 32,
            "maxEvidenceBindings": 64,
            "maxCoverVisits": max_visits,
        },
        "lexical": null,
    })
}

#[test]
fn redundancy_biguint_avoids_i128_overflow_and_negative_i64_wrap() {
    // 10 distinct documents with pairwise-coprime Jaccard denominators so LCM exceeds i64::MAX and i128::MAX.
    let sizes: [usize; 10] = [3, 5, 7, 11, 13, 17, 19, 23, 29, 31];
    let mut texts: Vec<String> = Vec::new();
    for (idx, &sz) in sizes.iter().enumerate() {
        let mut words = vec!["shared".to_string()];
        for k in 0..sz {
            words.push(format!("d{idx}w{k}"));
        }
        texts.push(words.join(" "));
    }
    let ids: Vec<String> = (0..10).map(|i| format!("ev-{i:02}")).collect();
    let reqs: Vec<String> = (0..10).map(|i| format!("req-{i:02}")).collect();
    let ev: Vec<(&str, &str)> = ids
        .iter()
        .zip(texts.iter())
        .map(|(id, t)| (id.as_str(), t.as_str()))
        .collect();
    let bindings: Vec<Value> = ids
        .iter()
        .zip(reqs.iter())
        .enumerate()
        .map(|(i, (id, req))| {
            json!({
                "id": format!("b-{i:02}"),
                "nodeId": "target",
                "evidenceId": id,
                "requirements": [req],
            })
        })
        .collect();
    let (image, graph) = make_image_and_graph(ev, bindings);
    let req_refs: Vec<&str> = reqs.iter().map(String::as_str).collect();
    let plan = make_plan("minimum-cover-redundancy-v1", 10, req_refs, 5000, "2026-06-01");
    let out = evaluate(&image, &graph, &json!("q"), &plan);
    assert_eq!(out["status"], "SATISFIED");
    let red = &out["decision"]["redundancy"];
    let num = red["numerator"].as_f64().expect("positive finite numerator");
    let den = red["denominator"].as_f64().expect("positive finite denominator");
    assert!(num > 0.0, "numerator must be positive, got {num}");
    assert!(den > 0.0, "denominator must be positive, got {den}");
    assert!(num <= den, "Jaccard redundancy must be <= 1, got {num}/{den}");
    // Exact IEEE-754 parity with Node TS Number(bigint) on the 10-doc coprime case.
    assert_eq!(num.to_bits(), 5.217855199157299e23_f64.to_bits());
    assert_eq!(den.to_bits(), 1.4089515303132152e25_f64.to_bits());

    // 10-doc large-prime-union case whose reduced numerator (144 bits) and denominator (151 bits) both exceed i128::MAX.
    let sizes_big: [usize; 10] = [50, 52, 56, 62, 68, 74, 80, 86, 92, 98];
    let mut texts_big: Vec<String> = Vec::new();
    for (idx, &sz) in sizes_big.iter().enumerate() {
        let mut words = vec!["shared".to_string()];
        for k in 0..sz {
            words.push(format!("b{idx}w{k}"));
        }
        texts_big.push(words.join(" "));
    }
    let ids_big: Vec<String> = (0..10).map(|i| format!("evb-{i:02}")).collect();
    let reqs_big: Vec<String> = (0..10).map(|i| format!("reqb-{i:02}")).collect();
    let ev_big: Vec<(&str, &str)> = ids_big
        .iter()
        .zip(texts_big.iter())
        .map(|(id, t)| (id.as_str(), t.as_str()))
        .collect();
    let bindings_big: Vec<Value> = ids_big
        .iter()
        .zip(reqs_big.iter())
        .enumerate()
        .map(|(i, (id, req))| {
            json!({
                "id": format!("bb-{i:02}"),
                "nodeId": "target",
                "evidenceId": id,
                "requirements": [req],
            })
        })
        .collect();
    let (image_big, graph_big) = make_image_and_graph(ev_big, bindings_big);
    let req_refs_big: Vec<&str> = reqs_big.iter().map(String::as_str).collect();
    let plan_big = make_plan("minimum-cover-redundancy-v1", 10, req_refs_big, 5000, "2026-06-01");
    let out_big = evaluate(&image_big, &graph_big, &json!("q"), &plan_big);
    assert_eq!(out_big["status"], "SATISFIED");
    let red_big = &out_big["decision"]["redundancy"];
    let num_big = red_big["numerator"].as_f64().expect("finite >i128 numerator");
    let den_big = red_big["denominator"].as_f64().expect("finite >i128 denominator");
    assert_eq!(num_big.to_bits(), 1.1498328415488703e43_f64.to_bits());
    assert_eq!(den_big.to_bits(), 1.6253506533816102e45_f64.to_bits());
}

#[test]
fn mask_key_avoids_plus_and_pipe_delimiter_collisions() {
    let (image, graph) = make_image_and_graph(
        vec![("ev-1", "a b"), ("ev-2", "a+b")],
        vec![
            json!({"id": "b1", "nodeId": "target", "evidenceId": "ev-1", "requirements": ["a", "b"]}),
            json!({"id": "b2", "nodeId": "target", "evidenceId": "ev-2", "requirements": ["a+b"]}),
        ],
    );
    let plan = make_plan("minimum-cover", 2, vec!["a", "b", "a+b"], 100, "2026-06-01");
    let out = evaluate(&image, &graph, &json!("q"), &plan);
    assert_eq!(out["status"], "SATISFIED");
    assert_eq!(out["evidenceIds"], json!(["ev-1", "ev-2"]));

    // Cross-frontier delimiter collision: "a|F_O=b" in F_S must not collide with F_S="a" + F_O="b".
    let probe = evaluate(
        &json!({"version": 1, "evidence": [{"id": "e1", "text": "x"}, {"id": "e2", "text": "y"}]}),
        &json!({}),
        &json!("q"),
        &json!({}),
    );
    let kroot = probe["roots"]["knowledgeRoot"].as_str().unwrap().to_string();
    let x_image = json!({"version": 1, "evidence": [{"id": "e1", "text": "x"}, {"id": "e2", "text": "y"}]});
    let x_graph = json!({
        "version": 1,
        "knowledgeRoot": kroot,
        "provenance": {"producer": "w13-test"},
        "nodes": [{"id": "anchor"}, {"id": "ns"}, {"id": "no"}],
        "relations": [
            {"id": "rs", "from": "anchor", "relation": "permits", "to": "ns"},
            {"id": "ro", "from": "anchor", "relation": "obliges", "to": "no"},
        ],
        "bindings": [
            {"id": "b1", "nodeId": "ns", "evidenceId": "e1", "requirements": ["a|F_O=b"]},
            {"id": "b2", "nodeId": "ns", "evidenceId": "e2", "requirements": ["a"]},
            {"id": "b3", "nodeId": "no", "evidenceId": "e2", "requirements": ["b"]},
        ],
    });
    let x_plan = json!({
        "version": 1,
        "anchor": {"mode": "supplied", "witness": [{"nodeId": "anchor"}]},
        "frontierMap": {"permits": "F_S", "obliges": "F_O"},
        "depth": 2,
        "cardinalityBound": 2,
        "coverageMode": "requirements",
        "requirements": {"F_S": ["a", "a|F_O=b"], "F_O": ["b"], "F_Q": [], "F_T": [], "F_A": []},
        "floors": {"F_S": "1", "F_O": "1", "F_Q": "0", "F_T": "0", "F_A": "0"},
        "profile": "minimum-cover",
        "asOf": "2026-06-01",
        "minAuthority": null,
        "bounds": {
            "maxAnchorNodes": 16, "maxClosureNodes": 32, "maxClosureEdges": 32,
            "maxFrontierEvidence": 64, "maxRequirementsPerFrontier": 32,
            "maxEvidenceBindings": 64, "maxCoverVisits": 100,
        },
        "lexical": null,
    });
    let x_out = evaluate(&x_image, &x_graph, &json!("q"), &x_plan);
    assert_eq!(x_out["status"], "SATISFIED");
    assert_eq!(x_out["evidenceIds"], json!(["e1", "e2"]));
}

#[test]
fn lazy_combinations_respect_max_cover_visits_without_oom() {
    // 30 distinct candidates with cardinalityBound=10 (C(30,10)=30,045,015) but maxCoverVisits=50.
    let ids: Vec<String> = (0..30).map(|i| format!("ev-{i:02}")).collect();
    let reqs: Vec<String> = (0..30).map(|i| format!("req-{i:02}")).collect();
    let ev: Vec<(&str, &str)> = ids.iter().map(|id| (id.as_str(), "doc text")).collect();
    let bindings: Vec<Value> = ids
        .iter()
        .zip(reqs.iter())
        .enumerate()
        .map(|(i, (id, req))| {
            json!({
                "id": format!("b-{i:02}"),
                "nodeId": "target",
                "evidenceId": id,
                "requirements": [req],
            })
        })
        .collect();
    let (image, graph) = make_image_and_graph(ev, bindings);
    let req_refs: Vec<&str> = reqs.iter().map(String::as_str).collect();
    let plan = make_plan("minimum-cover", 10, req_refs, 50, "2026-06-01");
    let start = std::time::Instant::now();
    let out = evaluate(&image, &graph, &json!("q"), &plan);
    assert_eq!(out["status"], "SEARCH_BOUND_EXCEEDED");
    assert!(
        start.elapsed().as_millis() < 500,
        "lazy combination search should terminate immediately on maxCoverVisits"
    );
}

#[test]
fn utf16_sorting_places_astral_before_pua_matching_js() {
    // U+10000 encodes as [0xD800, 0xDC00] in UTF-16 < U+E000 [0xE000], opposite of UTF-8 order.
    let astral = "\u{10000}";
    let pua = "\u{e000}";
    let (image, graph) = make_image_and_graph(
        vec![(pua, "same"), (astral, "same")],
        vec![
            json!({"id": "b1", "nodeId": "target", "evidenceId": pua, "requirements": ["r1"]}),
            json!({"id": "b2", "nodeId": "target", "evidenceId": astral, "requirements": ["r1"]}),
        ],
    );
    let plan = make_plan("minimum-cover", 1, vec!["r1"], 100, "2026-06-01");
    let out = evaluate(&image, &graph, &json!("q"), &plan);
    assert_eq!(out["status"], "SATISFIED");
    assert_eq!(out["frontiers"]["F_S"], json!([astral, pua]));
    assert_eq!(out["evidenceIds"], json!([astral]));
}

#[test]
fn rejects_impossible_calendar_dates_and_accepts_leap_day() {
    let (image, graph) = make_image_and_graph(
        vec![("ev-1", "doc")],
        vec![json!({
            "id": "b1",
            "nodeId": "target",
            "evidenceId": "ev-1",
            "requirements": ["r1"],
            "validFrom": "2024-02-29",
        })],
    );
    for bad_date in ["2026-02-31", "2026-02-29", "1900-02-29", "2026-04-31", "2026-00-01", "2026-13-01", "2026-99-99"] {
        let plan = make_plan("minimum-cover", 1, vec!["r1"], 100, bad_date);
        let out = evaluate(&image, &graph, &json!("q"), &plan);
        assert_eq!(out["status"], "PLAN_INVALID", "date {bad_date} must be rejected");
    }
    let leap_plan = make_plan("minimum-cover", 1, vec!["r1"], 100, "2024-02-29");
    assert_eq!(evaluate(&image, &graph, &json!("q"), &leap_plan)["status"], "SATISFIED");

    let (_, bad_graph) = make_image_and_graph(
        vec![("ev-1", "doc")],
        vec![json!({
            "id": "b1",
            "nodeId": "target",
            "evidenceId": "ev-1",
            "requirements": ["r1"],
            "validFrom": "2026-02-31",
            "validUntil": "2026-99-99",
        })],
    );
    let ok_plan = make_plan("minimum-cover", 1, vec!["r1"], 100, "2026-06-01");
    assert_eq!(evaluate(&image, &bad_graph, &json!("q"), &ok_plan)["status"], "GRAPH_INVALID");

    // Trailing-dot floor like "1." must also be rejected as PLAN_INVALID.
    let mut bad_floor_plan = make_plan("minimum-cover", 1, vec!["r1"], 100, "2026-06-01");
    bad_floor_plan["floors"]["F_S"] = json!("1.");
    assert_eq!(evaluate(&image, &graph, &json!("q"), &bad_floor_plan)["status"], "PLAN_INVALID");
}
