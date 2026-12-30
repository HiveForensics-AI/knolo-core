mod canon;

use canon::{digest, obj, string_array};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet, HashSet};

const FRONTIERS: [&str; 5] = ["F_S", "F_O", "F_Q", "F_T", "F_A"];
const PROFILES: [&str; 3] = ["minimum-cover", "minimum-cover-redundancy-v1", "exp1-lexicographic"];
const BOUNDS: [&str; 7] = [
    "maxAnchorNodes",
    "maxClosureNodes",
    "maxClosureEdges",
    "maxFrontierEvidence",
    "maxRequirementsPerFrontier",
    "maxEvidenceBindings",
    "maxCoverVisits",
];

pub fn evaluate(image_in: &Value, graph_in: &Value, query_in: &Value, plan_in: &Value) -> Value {
    let query_value = match query_in.as_str() {
        Some(text) => Value::String(text.to_string()),
        None => Value::Null,
    };
    let query_root = digest(&query_value);
    let plan_root = digest(plan_in);
    let image = prepare_image(image_in);
    let knowledge_root = match &image {
        Some(prepared) => prepared.root.clone(),
        None => digest(&obj(vec![("image", image_in.clone()), ("invalidImage", Value::Bool(true))])),
    };
    let graph = prepare_graph(graph_in);
    let semantic_root = match &graph {
        Some(prepared) => digest(&obj(vec![
            ("graph", prepared.normalized.clone()),
            ("knowledgeRoot", Value::String(prepared.knowledge_root.clone())),
        ])),
        None => digest(&obj(vec![("graph", graph_in.clone()), ("invalid", Value::Bool(true))])),
    };
    let parsed_plan = validate_plan(plan_in);
    let ctx = Ctx { knowledge_root, semantic_root, query_root, plan_root };

    let Some(plan) = parsed_plan else {
        return emit(&ctx, "PLAN_INVALID", &[], &empty_frontiers(), &[], &[], None, &empty_anchor(), None);
    };
    let (Some(image), Some(graph)) = (image, graph) else {
        return emit(&ctx, "GRAPH_INVALID", &[], &empty_frontiers(), &[], &[], None, &empty_anchor(), Some(&plan));
    };
    let unbound = graph.knowledge_root != image.root
        || graph.bindings.iter().any(|binding| !image.texts.contains_key(&binding.evidence_id));
    let lexical_unbound = plan.lexical.as_ref().is_some_and(|(_, ids)| ids.iter().any(|id| !image.texts.contains_key(id)));
    if unbound || lexical_unbound {
        return emit(&ctx, "GRAPH_NOT_BOUND", &[], &empty_frontiers(), &[], &[], None, &empty_anchor(), Some(&plan));
    }

    let commitment = resolve_anchor(query_in.as_str().unwrap_or(""), &graph.nodes, &plan);
    if commitment.nodes.iter().any(|id| !graph.nodes.contains(id)) {
        return emit(&ctx, "ANCHOR_REJECTED", &[], &empty_frontiers(), &[], &[], None, &commitment.value, Some(&plan));
    }
    let Some(closed) = close(&graph, &plan, &commitment.nodes) else {
        return emit(&ctx, "CLOSURE_BOUND_EXCEEDED", &[], &empty_frontiers(), &[], &[], None, &commitment.value, Some(&plan));
    };
    let cover = select_cover(&plan, &closed.admissions, &image.texts);
    emit(
        &ctx,
        &cover.status,
        &cover.evidence_ids,
        &closed.frontiers,
        &closed.witnesses,
        &cover.choices,
        Some(&cover.decision),
        &commitment.value,
        Some(&plan),
    )
}

struct Ctx {
    knowledge_root: String,
    semantic_root: String,
    query_root: String,
    plan_root: String,
}

struct PreparedImage {
    root: String,
    texts: BTreeMap<String, String>,
}

struct Binding {
    id: String,
    node_id: String,
    evidence_id: String,
    requirements: Vec<String>,
    authority: Option<i64>,
    unauthorized: bool,
    valid_from: Option<String>,
    valid_until: Option<String>,
    provenance: Option<String>,
}

struct Relation {
    id: String,
    from: String,
    relation: String,
    to: String,
}

struct PreparedGraph {
    knowledge_root: String,
    normalized: Value,
    nodes: BTreeSet<String>,
    relations: Vec<Relation>,
    bindings: Vec<Binding>,
}

struct Plan {
    anchor_mode: String,
    procedure: Option<String>,
    witness: Vec<(String, Option<String>)>,
    frontier_map: BTreeMap<String, String>,
    depth: i64,
    cardinality_bound: i64,
    coverage_mode: String,
    requirements: BTreeMap<String, Vec<String>>,
    floors: BTreeMap<String, String>,
    profile: String,
    as_of: String,
    min_authority: Option<i64>,
    bounds: BTreeMap<String, i64>,
    lexical: Option<(String, Vec<String>)>,
}

struct AnchorCommit {
    value: Value,
    nodes: Vec<String>,
}

struct Admission {
    evidence_id: String,
    frontier: String,
    applicable: bool,
    requirements: Vec<String>,
}

struct Closed {
    frontiers: Value,
    witnesses: Vec<Value>,
    admissions: Vec<Admission>,
}

#[derive(Clone, PartialEq, Eq, PartialOrd, Ord)]
enum MaskKey {
    NonEmpty(Vec<String>),
    Requirements(Vec<(usize, Vec<String>)>),
}

impl MaskKey {
    fn is_empty(&self) -> bool {
        match self {
            MaskKey::NonEmpty(items) => items.is_empty(),
            MaskKey::Requirements(parts) => parts.is_empty(),
        }
    }
}

#[derive(Clone)]
struct Candidate {
    id: String,
    mask: MaskKey,
    requirements: BTreeMap<String, BTreeSet<String>>,
    nonempty: BTreeSet<String>,
    tokens: Vec<String>,
}

struct Cover {
    status: String,
    evidence_ids: Vec<String>,
    choices: Vec<Value>,
    decision: Value,
}

fn emit(
    ctx: &Ctx,
    status: &str,
    evidence_ids: &[String],
    frontiers: &Value,
    witnesses: &[Value],
    choices: &[Value],
    decision: Option<&Value>,
    anchor: &Value,
    plan: Option<&Plan>,
) -> Value {
    let decision = decision.cloned().unwrap_or_else(|| base_decision(status, plan));
    let anchor_root = digest(anchor);
    let frontier_root = digest(frontiers);
    let witness_root = digest(&Value::Array(witnesses.to_vec()));
    let evidence_root = digest(&Value::Array(choices.to_vec()));
    let decision_root = digest(&decision);
    let kar = digest(&obj(vec![
        ("anchorRoot", Value::String(anchor_root.clone())),
        ("decisionRoot", Value::String(decision_root.clone())),
        ("evidenceSetRoot", Value::String(evidence_root.clone())),
        ("frontierRoot", Value::String(frontier_root.clone())),
        ("knowledgeRoot", Value::String(ctx.knowledge_root.clone())),
        ("planRoot", Value::String(ctx.plan_root.clone())),
        ("queryRoot", Value::String(ctx.query_root.clone())),
        ("semanticRoot", Value::String(ctx.semantic_root.clone())),
    ]));
    obj(vec![
        ("choices", Value::Array(choices.to_vec())),
        ("decision", decision),
        ("evidenceIds", string_array(evidence_ids)),
        ("frontiers", frontiers.clone()),
        ("roots", obj(vec![
            ("anchorRoot", Value::String(anchor_root)),
            ("decisionRoot", Value::String(decision_root)),
            ("evidenceSetRoot", Value::String(evidence_root)),
            ("frontierRoot", Value::String(frontier_root)),
            ("frontierWitnessRoot", Value::String(witness_root)),
            ("karRoot", Value::String(kar)),
            ("knowledgeRoot", Value::String(ctx.knowledge_root.clone())),
            ("planRoot", Value::String(ctx.plan_root.clone())),
            ("queryRoot", Value::String(ctx.query_root.clone())),
            ("semanticRoot", Value::String(ctx.semantic_root.clone())),
        ])),
        ("status", Value::String(status.to_string())),
        ("witnesses", Value::Array(witnesses.to_vec())),
    ])
}

fn base_decision(status: &str, plan: Option<&Plan>) -> Value {
    let mut coverage = Map::new();
    for frontier in FRONTIERS {
        let required = plan.map(|item| required_count(item, frontier)).unwrap_or(0);
        coverage.insert(frontier.to_string(), pair(0, required));
    }
    obj(vec![
        ("cardinality", Value::from(0)),
        ("coverage", Value::Object(coverage)),
        ("profile", Value::String(plan.map(|item| item.profile.clone()).unwrap_or_default())),
        ("status", Value::String(status.to_string())),
    ])
}

fn pair(covered: i64, required: i64) -> Value {
    obj(vec![("covered", Value::from(covered)), ("required", Value::from(required))])
}

fn required_count(plan: &Plan, frontier: &str) -> i64 {
    if plan.coverage_mode == "requirements" {
        plan.requirements.get(frontier).map(|items| items.len() as i64).unwrap_or(0)
    } else {
        1
    }
}

fn empty_frontiers() -> Value {
    let mut map = Map::new();
    for frontier in FRONTIERS {
        map.insert(frontier.to_string(), Value::Array(vec![]));
    }
    Value::Object(map)
}

fn empty_anchor() -> Value {
    obj(vec![
        ("mode", Value::Null),
        ("nodes", Value::Array(vec![])),
        ("procedure", Value::Null),
        ("witness", Value::Null),
    ])
}

fn only_keys(value: &Value, allowed: &[&str]) -> bool {
    value.as_object().is_some_and(|map| map.keys().all(|key| allowed.contains(&key.as_str())))
}

fn nonempty(value: &Value) -> Option<String> {
    match value.as_str() {
        Some(text) if !text.is_empty() => Some(text.to_string()),
        _ => None,
    }
}

fn is_root(value: &str) -> bool {
    let Some(hex) = value.strip_prefix("sha256-") else { return false };
    hex.len() == 64 && hex.bytes().all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase())
}

fn cmp_utf16(left: &str, right: &str) -> std::cmp::Ordering {
    left.encode_utf16().cmp(right.encode_utf16())
}

fn is_date(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.len() != 10
        || bytes[4] != b'-'
        || bytes[7] != b'-'
        || !bytes
            .iter()
            .enumerate()
            .all(|(index, byte)| index == 4 || index == 7 || byte.is_ascii_digit())
    {
        return false;
    }
    let Ok(year) = value[0..4].parse::<u32>() else { return false };
    let Ok(month) = value[5..7].parse::<u32>() else { return false };
    let Ok(day) = value[8..10].parse::<u32>() else { return false };
    if !(1..=12).contains(&month) || day < 1 {
        return false;
    }
    let max_day = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if (year % 4 == 0 && year % 100 != 0) || year % 400 == 0 {
                29
            } else {
                28
            }
        }
        _ => return false,
    };
    day <= max_day
}

fn prepare_image(input: &Value) -> Option<PreparedImage> {
    if !only_keys(input, &["version", "evidence"]) || input.get("version")? != &Value::from(1) {
        return None;
    }
    let mut evidence = Vec::new();
    let mut seen = BTreeSet::new();
    for row in input.get("evidence")?.as_array()? {
        if !only_keys(row, &["id", "text"]) {
            return None;
        }
        let id = nonempty(row.get("id")?)?;
        let text = row.get("text")?.as_str()?.to_string();
        if !seen.insert(id.clone()) {
            return None;
        }
        evidence.push((id, text));
    }
    evidence.sort_by(|left, right| cmp_utf16(&left.0, &right.0));
    let rows = evidence
        .iter()
        .map(|(id, text)| obj(vec![("id", Value::String(id.clone())), ("text", Value::String(text.clone()))]))
        .collect();
    Some(PreparedImage {
        root: digest(&obj(vec![("evidence", Value::Array(rows)), ("version", Value::from(1))])),
        texts: evidence.into_iter().collect(),
    })
}

fn prepare_graph(input: &Value) -> Option<PreparedGraph> {
    if !only_keys(input, &["bindings", "knowledgeRoot", "nodes", "provenance", "relations", "version"]) || input.get("version")? != &Value::from(1) {
        return None;
    }
    let knowledge_root = input.get("knowledgeRoot")?.as_str()?.to_string();
    if !is_root(&knowledge_root) {
        return None;
    }
    let provenance = input.get("provenance")?;
    if !only_keys(provenance, &["note", "producer"]) {
        return None;
    }
    let producer = nonempty(provenance.get("producer")?)?;
    let note = match provenance.get("note") {
        None => None,
        Some(value) => Some(value.as_str()?.to_string()),
    };
    let mut node_ids = Vec::new();
    let mut nodes = BTreeSet::new();
    for node in input.get("nodes")?.as_array()? {
        if !only_keys(node, &["id"]) {
            return None;
        }
        let id = nonempty(node.get("id")?)?;
        if !nodes.insert(id.clone()) {
            return None;
        }
        node_ids.push(id);
    }
    node_ids.sort_by(|left, right| cmp_utf16(left, right));
    let mut relations = Vec::new();
    let mut relation_ids = BTreeSet::new();
    for relation in input.get("relations")?.as_array()? {
        if !only_keys(relation, &["from", "id", "relation", "to"]) {
            return None;
        }
        let id = nonempty(relation.get("id")?)?;
        let from = nonempty(relation.get("from")?)?;
        let symbol = nonempty(relation.get("relation")?)?;
        let to = nonempty(relation.get("to")?)?;
        if !relation_ids.insert(id.clone()) || !nodes.contains(&from) || !nodes.contains(&to) {
            return None;
        }
        relations.push(Relation { id, from, relation: symbol, to });
    }
    relations.sort_by(|left, right| cmp_utf16(&left.id, &right.id));
    let mut bindings = Vec::new();
    let mut binding_ids = BTreeSet::new();
    for binding in input.get("bindings")?.as_array()? {
        if !only_keys(binding, &["authority", "evidenceId", "id", "nodeId", "provenance", "requirements", "unauthorized", "validFrom", "validUntil"]) {
            return None;
        }
        let id = nonempty(binding.get("id")?)?;
        let node_id = nonempty(binding.get("nodeId")?)?;
        let evidence_id = nonempty(binding.get("evidenceId")?)?;
        if !binding_ids.insert(id.clone()) || !nodes.contains(&node_id) {
            return None;
        }
        let mut requirements = Vec::new();
        let mut seen = BTreeSet::new();
        for requirement in binding.get("requirements")?.as_array()? {
            let text = nonempty(requirement)?;
            if !seen.insert(text.clone()) {
                return None;
            }
            requirements.push(text);
        }
        requirements.sort_by(|left, right| cmp_utf16(left, right));
        let authority = match binding.get("authority") {
            None => None,
            Some(value) => Some(value.as_i64()?),
        };
        let unauthorized = match binding.get("unauthorized") {
            None => false,
            Some(Value::Bool(true)) => true,
            Some(Value::Bool(false)) => false,
            _ => return None,
        };
        let valid_from = optional_date(binding, "validFrom")?;
        let valid_until = optional_date(binding, "validUntil")?;
        let binding_provenance = match binding.get("provenance") {
            None => None,
            Some(value) => Some(nonempty(value)?),
        };
        bindings.push(Binding {
            id,
            node_id,
            evidence_id,
            requirements,
            authority,
            unauthorized,
            valid_from,
            valid_until,
            provenance: binding_provenance,
        });
    }
    bindings.sort_by(|left, right| cmp_utf16(&left.id, &right.id));
    Some(PreparedGraph {
        normalized: normalized_graph(&knowledge_root, &producer, note.as_deref(), &node_ids, &relations, &bindings),
        knowledge_root,
        nodes,
        relations,
        bindings,
    })
}

fn optional_date(binding: &Value, key: &str) -> Option<Option<String>> {
    match binding.get(key) {
        None => Some(None),
        Some(value) => {
            let text = value.as_str()?;
            if is_date(text) { Some(Some(text.to_string())) } else { None }
        }
    }
}

fn normalized_graph(root: &str, producer: &str, note: Option<&str>, nodes: &[String], relations: &[Relation], bindings: &[Binding]) -> Value {
    let mut provenance = vec![("producer", Value::String(producer.to_string()))];
    if let Some(note) = note {
        provenance.push(("note", Value::String(note.to_string())));
    }
    let node_json = nodes.iter().map(|id| obj(vec![("id", Value::String(id.clone()))])).collect();
    let relation_json = relations
        .iter()
        .map(|relation| {
            obj(vec![
                ("from", Value::String(relation.from.clone())),
                ("id", Value::String(relation.id.clone())),
                ("relation", Value::String(relation.relation.clone())),
                ("to", Value::String(relation.to.clone())),
            ])
        })
        .collect();
    let binding_json = bindings.iter().map(binding_json).collect();
    obj(vec![
        ("bindings", Value::Array(binding_json)),
        ("knowledgeRoot", Value::String(root.to_string())),
        ("nodes", Value::Array(node_json)),
        ("provenance", obj(provenance)),
        ("relations", Value::Array(relation_json)),
        ("version", Value::from(1)),
    ])
}

fn binding_json(binding: &Binding) -> Value {
    let mut entries = vec![
        ("evidenceId", Value::String(binding.evidence_id.clone())),
        ("id", Value::String(binding.id.clone())),
        ("nodeId", Value::String(binding.node_id.clone())),
        ("requirements", string_array(&binding.requirements)),
    ];
    if let Some(authority) = binding.authority {
        entries.push(("authority", Value::from(authority)));
    }
    if binding.unauthorized {
        entries.push(("unauthorized", Value::Bool(true)));
    }
    if let Some(from) = &binding.valid_from {
        entries.push(("validFrom", Value::String(from.clone())));
    }
    if let Some(until) = &binding.valid_until {
        entries.push(("validUntil", Value::String(until.clone())));
    }
    if let Some(provenance) = &binding.provenance {
        entries.push(("provenance", Value::String(provenance.clone())));
    }
    obj(entries)
}

fn validate_plan(input: &Value) -> Option<Plan> {
    if !only_keys(input, &["anchor", "asOf", "bounds", "cardinalityBound", "coverageMode", "depth", "floors", "frontierMap", "lexical", "minAuthority", "profile", "requirements", "version"]) {
        return None;
    }
    if input.get("version")? != &Value::from(1) {
        return None;
    }
    let depth = input.get("depth")?.as_i64()?;
    let cardinality_bound = input.get("cardinalityBound")?.as_i64()?;
    if depth < 0 || cardinality_bound < 0 {
        return None;
    }
    let coverage_mode = nonempty(input.get("coverageMode")?)?;
    if coverage_mode != "requirements" && coverage_mode != "nonempty" {
        return None;
    }
    let profile = nonempty(input.get("profile")?)?;
    if !PROFILES.contains(&profile.as_str()) {
        return None;
    }
    let as_of = nonempty(input.get("asOf")?)?;
    if !is_date(&as_of) {
        return None;
    }
    let min_authority = match input.get("minAuthority")? {
        Value::Null => None,
        value => Some(value.as_i64()?),
    };
    let (anchor_mode, procedure, witness) = validate_anchor(input.get("anchor")?)?;
    let frontier_map = validate_frontier_map(input.get("frontierMap")?)?;
    let requirements = validate_requirements(input.get("requirements")?)?;
    let floors = validate_floors(input.get("floors")?)?;
    let bounds = validate_bounds(input.get("bounds")?)?;
    if requirements.values().any(|items| items.len() as i64 > bounds["maxRequirementsPerFrontier"]) {
        return None;
    }
    let lexical = validate_lexical(input.get("lexical")?)?;
    Some(Plan {
        anchor_mode,
        procedure,
        witness,
        frontier_map,
        depth,
        cardinality_bound,
        coverage_mode,
        requirements,
        floors,
        profile,
        as_of,
        min_authority,
        bounds,
        lexical,
    })
}

fn validate_anchor(input: &Value) -> Option<(String, Option<String>, Vec<(String, Option<String>)>)> {
    let mode = nonempty(input.get("mode")?)?;
    if mode == "recompute" {
        if !only_keys(input, &["mode", "procedure"]) || input.get("procedure")?.as_str() != Some("member-id-v1") {
            return None;
        }
        return Some(("recompute".to_string(), Some("member-id-v1".to_string()), Vec::new()));
    }
    if mode != "supplied" || !only_keys(input, &["mode", "witness"]) {
        return None;
    }
    let mut witness = Vec::new();
    for record in input.get("witness")?.as_array()? {
        if !only_keys(record, &["nodeId", "queryTerm"]) {
            return None;
        }
        let node_id = nonempty(record.get("nodeId")?)?;
        let query_term = match record.get("queryTerm") {
            None => None,
            Some(value) => Some(value.as_str()?.to_string()),
        };
        witness.push((node_id, query_term));
    }
    Some(("supplied".to_string(), None, witness))
}

fn validate_frontier_map(input: &Value) -> Option<BTreeMap<String, String>> {
    let mut map = BTreeMap::new();
    for (symbol, label) in input.as_object()? {
        if symbol.is_empty() || !FRONTIERS.contains(&label.as_str()?) {
            return None;
        }
        map.insert(symbol.clone(), label.as_str()?.to_string());
    }
    Some(map)
}

fn validate_requirements(input: &Value) -> Option<BTreeMap<String, Vec<String>>> {
    if !only_keys(input, &FRONTIERS) {
        return None;
    }
    let mut out = BTreeMap::new();
    for frontier in FRONTIERS {
        let mut items = Vec::new();
        let mut seen = BTreeSet::new();
        for item in input.get(frontier)?.as_array()? {
            let text = nonempty(item)?;
            if !seen.insert(text.clone()) {
                return None;
            }
            items.push(text);
        }
        out.insert(frontier.to_string(), items);
    }
    Some(out)
}

fn validate_floors(input: &Value) -> Option<BTreeMap<String, String>> {
    if !only_keys(input, &FRONTIERS) {
        return None;
    }
    let mut out = BTreeMap::new();
    for frontier in FRONTIERS {
        let floor = input.get(frontier)?.as_str()?.to_string();
        floor_micros(&floor)?;
        out.insert(frontier.to_string(), floor);
    }
    Some(out)
}

fn validate_bounds(input: &Value) -> Option<BTreeMap<String, i64>> {
    if !only_keys(input, &BOUNDS) {
        return None;
    }
    let mut out = BTreeMap::new();
    for name in BOUNDS {
        let value = input.get(name)?.as_i64()?;
        if value < 0 {
            return None;
        }
        out.insert(name.to_string(), value);
    }
    Some(out)
}

fn validate_lexical(input: &Value) -> Option<Option<(String, Vec<String>)>> {
    if input.is_null() {
        return Some(None);
    }
    if !only_keys(input, &["evidenceIds", "frontier"]) {
        return None;
    }
    let frontier = nonempty(input.get("frontier")?)?;
    if !FRONTIERS.contains(&frontier.as_str()) {
        return None;
    }
    let mut ids = Vec::new();
    for id in input.get("evidenceIds")?.as_array()? {
        ids.push(nonempty(id)?);
    }
    Some(Some((frontier, ids)))
}

fn floor_micros(floor: &str) -> Option<i64> {
    let (whole, frac) = match floor.split_once('.') {
        Some((whole, frac)) => (whole, frac),
        None => (floor, ""),
    };
    if whole.is_empty()
        || (floor.contains('.') && frac.is_empty())
        || frac.len() > 6
        || !whole.bytes().all(|byte| byte.is_ascii_digit())
        || !frac.bytes().all(|byte| byte.is_ascii_digit())
    {
        return None;
    }
    if floor.matches('.').count() > 1 {
        return None;
    }
    let whole_n: i64 = whole.parse().ok()?;
    let mut padded = frac.to_string();
    while padded.len() < 6 {
        padded.push('0');
    }
    let frac_n: i64 = if padded.is_empty() { 0 } else { padded.parse().ok()? };
    whole_n.checked_mul(1_000_000)?.checked_add(frac_n)
}

fn resolve_anchor(query: &str, nodes: &BTreeSet<String>, plan: &Plan) -> AnchorCommit {
    if plan.anchor_mode == "recompute" {
        let resolved = member_ids(query, nodes);
        return AnchorCommit {
            value: obj(vec![
                ("mode", Value::String("recompute".to_string())),
                ("nodes", string_array(&resolved)),
                ("procedure", Value::String(plan.procedure.clone().unwrap_or_default())),
                ("witness", Value::Null),
            ]),
            nodes: resolved,
        };
    }
    let mut witness = plan.witness.clone();
    witness.sort_by(|left, right| {
        cmp_utf16(&left.0, &right.0)
            .then_with(|| cmp_utf16(left.1.as_deref().unwrap_or(""), right.1.as_deref().unwrap_or("")))
    });
    let mut node_ids: Vec<String> = witness.iter().map(|(id, _)| id.clone()).collect();
    node_ids.sort_by(|left, right| cmp_utf16(left, right));
    node_ids.dedup();
    let records = witness
        .iter()
        .map(|(id, term)| {
            let mut entries = vec![("nodeId", Value::String(id.clone()))];
            if let Some(term) = term {
                entries.push(("queryTerm", Value::String(term.clone())));
            }
            obj(entries)
        })
        .collect();
    AnchorCommit {
        value: obj(vec![
            ("mode", Value::String("supplied".to_string())),
            ("nodes", string_array(&node_ids)),
            ("procedure", Value::Null),
            ("witness", Value::Array(records)),
        ]),
        nodes: node_ids,
    }
}

fn member_ids(query: &str, nodes: &BTreeSet<String>) -> Vec<String> {
    let mut found = BTreeSet::new();
    let mut current = String::new();
    for ch in query.chars() {
        if ch.is_ascii_alphanumeric() || matches!(ch, '_' | ':' | '-') {
            current.push(ch);
        } else if !current.is_empty() {
            if nodes.contains(&current) {
                found.insert(current.clone());
            }
            current.clear();
        }
    }
    if nodes.contains(&current) {
        found.insert(current);
    }
    let mut ordered: Vec<String> = found.into_iter().collect();
    ordered.sort_by(|left, right| cmp_utf16(left, right));
    ordered
}

fn close(graph: &PreparedGraph, plan: &Plan, anchors: &[String]) -> Option<Closed> {
    if graph.bindings.len() as i64 > plan.bounds["maxEvidenceBindings"]
        || anchors.len() as i64 > plan.bounds["maxAnchorNodes"]
        || anchors.len() as i64 > plan.bounds["maxClosureNodes"]
    {
        return None;
    }
    let mut outgoing: BTreeMap<&str, Vec<&Relation>> = BTreeMap::new();
    for relation in &graph.relations {
        outgoing.entry(relation.from.as_str()).or_default().push(relation);
    }
    for list in outgoing.values_mut() {
        list.sort_by(|left, right| cmp_utf16(&left.id, &right.id));
    }
    let mut by_node: BTreeMap<&str, Vec<&Binding>> = BTreeMap::new();
    for binding in &graph.bindings {
        by_node.entry(binding.node_id.as_str()).or_default().push(binding);
    }
    let mut members: BTreeMap<&str, BTreeSet<String>> = FRONTIERS.into_iter().map(|frontier| (frontier, BTreeSet::new())).collect();
    let mut lists: BTreeMap<&str, Vec<String>> = FRONTIERS.into_iter().map(|frontier| (frontier, Vec::new())).collect();
    let mut witnesses = Vec::new();
    let mut witness_keys: BTreeSet<(String, String)> = BTreeSet::new();
    let mut admissions = Vec::new();
    let mut seen_states: BTreeSet<(String, String)> = BTreeSet::new();
    let mut seen_nodes = BTreeSet::new();
    let mut edges = 0i64;
    let mut current = Vec::new();
    for anchor in anchors {
        seen_states.insert((anchor.clone(), String::new()));
        seen_nodes.insert(anchor.clone());
        current.push(State {
            node_id: anchor.clone(),
            frontier: String::new(),
            depth: 0,
            anchor_id: anchor.clone(),
            path: vec![obj(vec![("node", Value::String(anchor.clone()))])],
        });
    }
    while !current.is_empty() {
        let mut next = Vec::new();
        for state in &current {
            if state.depth >= plan.depth {
                continue;
            }
            for relation in outgoing.get(state.node_id.as_str()).into_iter().flatten() {
                let Some(label) = plan.frontier_map.get(&relation.relation) else { continue };
                if edges + 1 > plan.bounds["maxClosureEdges"] {
                    return None;
                }
                edges += 1;
                let key = (relation.to.clone(), label.clone());
                if seen_states.contains(&key) {
                    continue;
                }
                if !seen_nodes.contains(&relation.to) {
                    if seen_nodes.len() as i64 + 1 > plan.bounds["maxClosureNodes"] {
                        return None;
                    }
                    seen_nodes.insert(relation.to.clone());
                }
                seen_states.insert(key);
                let mut path = state.path.clone();
                path.push(obj(vec![
                    ("node", Value::String(relation.to.clone())),
                    ("relation", Value::String(relation.id.clone())),
                ]));
                next.push(State {
                    node_id: relation.to.clone(),
                    frontier: label.clone(),
                    depth: state.depth + 1,
                    anchor_id: state.anchor_id.clone(),
                    path,
                });
            }
        }
        next.sort_by(|left, right| {
            cmp_utf16(&left.frontier, &right.frontier)
                .then_with(|| cmp_utf16(&left.node_id, &right.node_id))
        });
        for state in &next {
            if !admit(graph, plan, state, &by_node, &mut members, &mut lists, &mut witnesses, &mut witness_keys, &mut admissions) {
                return None;
            }
        }
        current = next;
    }
    if let Some((frontier, ids)) = &plan.lexical {
        let mut lexical_ids = ids.clone();
        lexical_ids.sort_by(|left, right| cmp_utf16(left, right));
        lexical_ids.dedup();
        for evidence_id in lexical_ids {
            if members.get(frontier.as_str()).is_some_and(|bucket| bucket.contains(&evidence_id)) {
                continue;
            }
            if members.get(frontier.as_str()).map(|bucket| bucket.len() as i64).unwrap_or(0) + 1 > plan.bounds["maxFrontierEvidence"] {
                return None;
            }
            members.get_mut(frontier.as_str()).unwrap().insert(evidence_id.clone());
            lists.get_mut(frontier.as_str()).unwrap().push(evidence_id.clone());
            witnesses.push(witness_json(&evidence_id, frontier, None, &[]));
            let related: Vec<&Binding> = graph.bindings.iter().filter(|binding| binding.evidence_id == evidence_id).collect();
            if related.is_empty() {
                admissions.push(Admission {
                    evidence_id,
                    frontier: frontier.clone(),
                    applicable: true,
                    requirements: Vec::new(),
                });
            } else {
                for binding in related {
                    let ok = applicable(binding, plan);
                    admissions.push(Admission {
                        evidence_id: evidence_id.clone(),
                        frontier: frontier.clone(),
                        applicable: ok,
                        requirements: if ok { binding.requirements.clone() } else { Vec::new() },
                    });
                }
            }
        }
    }
    for list in lists.values_mut() {
        list.sort_by(|left, right| cmp_utf16(left, right));
    }
    witnesses.sort_by(witness_order);
    let mut frontiers = Map::new();
    for frontier in FRONTIERS {
        frontiers.insert(frontier.to_string(), string_array(lists.get(frontier).unwrap()));
    }
    Some(Closed { frontiers: Value::Object(frontiers), witnesses, admissions })
}

struct State {
    node_id: String,
    frontier: String,
    depth: i64,
    anchor_id: String,
    path: Vec<Value>,
}

fn admit(
    _graph: &PreparedGraph,
    plan: &Plan,
    state: &State,
    by_node: &BTreeMap<&str, Vec<&Binding>>,
    members: &mut BTreeMap<&str, BTreeSet<String>>,
    lists: &mut BTreeMap<&str, Vec<String>>,
    witnesses: &mut Vec<Value>,
    witness_keys: &mut BTreeSet<(String, String)>,
    admissions: &mut Vec<Admission>,
) -> bool {
    if state.frontier.is_empty() {
        return true;
    }
    let frontier = state.frontier.as_str();
    for binding in by_node.get(state.node_id.as_str()).into_iter().flatten() {
        let bucket = members.get_mut(frontier).unwrap();
        if !bucket.contains(&binding.evidence_id) {
            if bucket.len() as i64 + 1 > plan.bounds["maxFrontierEvidence"] {
                return false;
            }
            bucket.insert(binding.evidence_id.clone());
            lists.get_mut(frontier).unwrap().push(binding.evidence_id.clone());
        }
        let key = (frontier.to_string(), binding.evidence_id.clone());
        if witness_keys.insert(key) {
            witnesses.push(witness_json(&binding.evidence_id, frontier, Some(state.anchor_id.as_str()), &state.path));
        }
        let ok = applicable(binding, plan);
        admissions.push(Admission {
            evidence_id: binding.evidence_id.clone(),
            frontier: frontier.to_string(),
            applicable: ok,
            requirements: if ok { binding.requirements.clone() } else { Vec::new() },
        });
    }
    true
}

fn applicable(binding: &Binding, plan: &Plan) -> bool {
    if binding.unauthorized {
        return false;
    }
    if let Some(minimum) = plan.min_authority {
        if binding.authority.is_none_or(|authority| authority < minimum) {
            return false;
        }
    }
    if binding.valid_from.as_ref().is_some_and(|from| plan.as_of < *from) {
        return false;
    }
    if binding.valid_until.as_ref().is_some_and(|until| plan.as_of >= *until) {
        return false;
    }
    true
}

fn witness_json(evidence_id: &str, frontier: &str, anchor: Option<&str>, path: &[Value]) -> Value {
    obj(vec![
        ("anchorId", anchor.map(|id| Value::String(id.to_string())).unwrap_or(Value::Null)),
        ("evidenceId", Value::String(evidence_id.to_string())),
        ("frontier", Value::String(frontier.to_string())),
        ("path", Value::Array(path.to_vec())),
    ])
}

fn witness_order(left: &Value, right: &Value) -> std::cmp::Ordering {
    fn field<'a>(value: &'a Value, key: &str) -> &'a str {
        value.get(key).and_then(Value::as_str).unwrap_or("")
    }
    cmp_utf16(field(left, "frontier"), field(right, "frontier"))
        .then_with(|| cmp_utf16(field(left, "evidenceId"), field(right, "evidenceId")))
        .then_with(|| cmp_utf16(field(left, "anchorId"), field(right, "anchorId")))
}

fn select_cover(plan: &Plan, admissions: &[Admission], texts: &BTreeMap<String, String>) -> Cover {
    let micros: BTreeMap<&str, i64> = FRONTIERS.into_iter().map(|frontier| (frontier, floor_micros(&plan.floors[frontier]).unwrap_or(0))).collect();
    let mut base = build_candidates(plan, admissions, texts);
    if plan.profile == "minimum-cover" {
        let mut best: BTreeMap<MaskKey, Candidate> = BTreeMap::new();
        for candidate in base {
            match best.get(&candidate.mask) {
                Some(current) if cmp_utf16(&current.id, &candidate.id) != std::cmp::Ordering::Greater => {}
                _ => {
                    best.insert(candidate.mask.clone(), candidate);
                }
            }
        }
        base = best.into_values().collect();
    }
    base.sort_by(|left, right| cmp_utf16(&left.id, &right.id));
    let limit = plan.bounds["maxCoverVisits"];
    let max_size = usize::try_from(plan.cardinality_bound).unwrap_or(usize::MAX).min(base.len());
    let mut visits = 0i64;

    if plan.profile == "minimum-cover" {
        for size in 0..=max_size {
            let mut iter = CombinationIter::new(base.len(), size);
            while let Some(indexes) = iter.next_combo() {
                visits += 1;
                if visits > limit {
                    return failed_cover(plan, "SEARCH_BOUND_EXCEEDED");
                }
                let combo: Vec<&Candidate> = indexes.iter().map(|index| &base[*index]).collect();
                let scored = coverage_of(plan, &combo, &micros);
                if scored.ok {
                    return satisfied(plan, &combo, scored.pairs, None);
                }
            }
        }
        return failed_cover(plan, "UNSATISFIED_EVIDENCE_REQUIREMENTS");
    }

    let mut best: Option<Exp1> = None;
    for size in 0..=max_size {
        let mut feasible = Vec::new();
        let mut iter = CombinationIter::new(base.len(), size);
        while let Some(indexes) = iter.next_combo() {
            visits += 1;
            if visits > limit {
                return failed_cover(plan, "SEARCH_BOUND_EXCEEDED");
            }
            let viewed: Vec<&Candidate> = indexes.iter().map(|index| &base[*index]).collect();
            let scored = coverage_of(plan, &viewed, &micros);
            if scored.ok {
                let combo: Vec<Candidate> = indexes.iter().map(|index| base[*index].clone()).collect();
                feasible.push((combo, scored));
            }
        }
        if plan.profile == "minimum-cover-redundancy-v1" && !feasible.is_empty() {
            let mut ranked: Vec<(Rat, Vec<Vec<u16>>, Vec<Candidate>, Scored)> = feasible
                .into_iter()
                .map(|(combo, scored)| {
                    let rat = redundancy(&combo);
                    let key = id_key(&combo);
                    (rat, key, combo, scored)
                })
                .collect();
            ranked.sort_by(|left, right| {
                compare_rat(&left.0, &right.0).then_with(|| left.1.cmp(&right.1))
            });
            let (redundant, _, winner_combo, winner_scored) = ranked.into_iter().next().unwrap();
            let viewed: Vec<&Candidate> = winner_combo.iter().collect();
            return satisfied(plan, &viewed, winner_scored.pairs, Some(redundant));
        }
        if plan.profile == "exp1-lexicographic" {
            for (combo, scored) in feasible {
                let current = Exp1 {
                    counts: scored.counts.clone(),
                    ids: combo.iter().map(|item| item.id.clone()).collect(),
                };
                if best.as_ref().is_none_or(|previous| better_exp1(&current, previous)) {
                    best = Some(current);
                }
            }
        }
    }
    if plan.profile == "exp1-lexicographic" {
        if let Some(winner) = best {
            let combo: Vec<&Candidate> = winner
                .ids
                .iter()
                .filter_map(|id| base.iter().find(|item| &item.id == id))
                .collect();
            let scored = coverage_of(plan, &combo, &micros);
            return satisfied(plan, &combo, scored.pairs, None);
        }
    }
    failed_cover(plan, "UNSATISFIED_EVIDENCE_REQUIREMENTS")
}

struct Exp1 {
    counts: BTreeMap<String, i64>,
    ids: Vec<String>,
}

struct Scored {
    ok: bool,
    pairs: BTreeMap<String, (i64, i64)>,
    counts: BTreeMap<String, i64>,
}

fn coverage_of(plan: &Plan, chosen: &[&Candidate], micros: &BTreeMap<&str, i64>) -> Scored {
    let mut pairs = BTreeMap::new();
    let mut counts = BTreeMap::new();
    let mut ok = true;
    for frontier in FRONTIERS {
        let (covered, required) = if plan.coverage_mode == "requirements" {
            let required_ids = &plan.requirements[frontier];
            let required = required_ids.len() as i64;
            let mut hit = BTreeSet::new();
            if required > 0 {
                for candidate in chosen {
                    if let Some(items) = candidate.requirements.get(frontier) {
                        for requirement in items {
                            if required_ids.iter().any(|item| item == requirement) {
                                hit.insert(requirement.clone());
                            }
                        }
                    }
                }
            }
            (hit.len() as i64, required)
        } else {
            let covered = if chosen.iter().any(|candidate| candidate.nonempty.contains(frontier)) { 1 } else { 0 };
            (covered, 1)
        };
        if !passes(covered, required, micros[frontier]) {
            ok = false;
        }
        pairs.insert(frontier.to_string(), (covered, required));
        counts.insert(frontier.to_string(), covered);
    }
    Scored { ok, pairs, counts }
}

fn passes(covered: i64, required: i64, micros: i64) -> bool {
    if required == 0 {
        return true;
    }
    i128::from(covered) * 1_000_000 >= i128::from(micros) * i128::from(required)
}

fn build_candidates(plan: &Plan, admissions: &[Admission], texts: &BTreeMap<String, String>) -> Vec<Candidate> {
    let mut grouped: BTreeMap<String, Candidate> = BTreeMap::new();
    for admission in admissions {
        if !admission.applicable {
            continue;
        }
        let candidate = grouped.entry(admission.evidence_id.clone()).or_insert_with(|| Candidate {
            id: admission.evidence_id.clone(),
            mask: MaskKey::NonEmpty(Vec::new()),
            requirements: BTreeMap::new(),
            nonempty: BTreeSet::new(),
            tokens: ascii_tokens(texts.get(&admission.evidence_id).map(String::as_str).unwrap_or("")),
        });
        candidate.nonempty.insert(admission.frontier.clone());
        let bucket = candidate.requirements.entry(admission.frontier.clone()).or_default();
        for requirement in &admission.requirements {
            bucket.insert(requirement.clone());
        }
    }
    let mut candidates = Vec::new();
    for mut candidate in grouped.into_values() {
        let mask = mask_key(plan, &candidate);
        if !mask.is_empty() {
            candidate.mask = mask;
            candidates.push(candidate);
        }
    }
    candidates.sort_by(|left, right| cmp_utf16(&left.id, &right.id));
    candidates
}

fn mask_key(plan: &Plan, candidate: &Candidate) -> MaskKey {
    if plan.coverage_mode == "nonempty" {
        let mut items: Vec<String> = candidate.nonempty.iter().cloned().collect();
        items.sort_by(|left, right| cmp_utf16(left, right));
        return MaskKey::NonEmpty(items);
    }
    let mut parts = Vec::new();
    for (frontier_index, frontier) in FRONTIERS.iter().enumerate() {
        let Some(items) = candidate.requirements.get(*frontier) else { continue };
        let mut ids: Vec<String> = items
            .iter()
            .filter(|id| plan.requirements[*frontier].iter().any(|required| required == *id))
            .cloned()
            .collect();
        ids.sort_by(|left, right| cmp_utf16(left, right));
        if !ids.is_empty() {
            parts.push((frontier_index, ids));
        }
    }
    MaskKey::Requirements(parts)
}

struct CombinationIter {
    length: usize,
    size: usize,
    index: Vec<usize>,
    started: bool,
    done: bool,
}

impl CombinationIter {
    fn new(length: usize, size: usize) -> Self {
        if size > length {
            Self {
                length,
                size,
                index: Vec::new(),
                started: false,
                done: true,
            }
        } else {
            Self {
                length,
                size,
                index: (0..size).collect(),
                started: false,
                done: false,
            }
        }
    }

    fn next_combo(&mut self) -> Option<&[usize]> {
        if self.done {
            return None;
        }
        if !self.started {
            self.started = true;
            if self.size == 0 {
                self.done = true;
            }
            return Some(&self.index);
        }
        let mut cursor = self.size - 1;
        while self.index[cursor] == self.length - self.size + cursor {
            if cursor == 0 {
                self.done = true;
                return None;
            }
            cursor -= 1;
        }
        self.index[cursor] += 1;
        for next in cursor + 1..self.size {
            self.index[next] = self.index[next - 1] + 1;
        }
        Some(&self.index)
    }
}

fn satisfied(plan: &Plan, combo: &[&Candidate], pairs: BTreeMap<String, (i64, i64)>, redundant: Option<Rat>) -> Cover {
    let mut evidence_ids: Vec<String> = combo.iter().map(|candidate| candidate.id.clone()).collect();
    evidence_ids.sort_by(|left, right| cmp_utf16(left, right));
    let choices = evidence_ids
        .iter()
        .map(|id| {
            let candidate = combo.iter().find(|item| &item.id == id).unwrap();
            let mut frontiers: Vec<String> = candidate.nonempty.iter().cloned().collect();
            frontiers.sort_by(|left, right| cmp_utf16(left, right));
            obj(vec![
                ("evidenceId", Value::String(id.clone())),
                ("frontiers", string_array(&frontiers)),
            ])
        })
        .collect();
    let mut coverage = Map::new();
    for frontier in FRONTIERS {
        let (covered, required) = pairs[frontier];
        coverage.insert(frontier.to_string(), pair(covered, required));
    }
    let mut decision = vec![
        ("cardinality", Value::from(evidence_ids.len() as i64)),
        ("coverage", Value::Object(coverage)),
        ("profile", Value::String(plan.profile.clone())),
        ("status", Value::String("SATISFIED".to_string())),
    ];
    if plan.profile == "minimum-cover-redundancy-v1" {
        if let Some(value) = redundant {
            decision.push((
                "redundancy",
                obj(vec![
                    ("denominator", value.d.to_json_value()),
                    ("numerator", value.n.to_json_value()),
                ]),
            ));
        }
    }
    Cover { status: "SATISFIED".to_string(), evidence_ids, choices, decision: obj(decision) }
}

fn failed_cover(plan: &Plan, status: &str) -> Cover {
    Cover {
        status: status.to_string(),
        evidence_ids: Vec::new(),
        choices: Vec::new(),
        decision: base_decision(status, Some(plan)),
    }
}

fn better_exp1(left: &Exp1, right: &Exp1) -> bool {
    for frontier in ["F_O", "F_S", "F_Q", "F_T", "F_A"] {
        let l = left.counts[frontier];
        let r = right.counts[frontier];
        if l != r {
            return l > r;
        }
    }
    if left.ids.len() != right.ids.len() {
        return left.ids.len() < right.ids.len();
    }
    id_list(&left.ids) < id_list(&right.ids)
}

fn id_key(combo: &[Candidate]) -> Vec<Vec<u16>> {
    let mut ids: Vec<Vec<u16>> = combo.iter().map(|item| item.id.encode_utf16().collect()).collect();
    ids.sort();
    ids
}

fn id_list(ids: &[String]) -> Vec<Vec<u16>> {
    let mut copy: Vec<Vec<u16>> = ids.iter().map(|item| item.encode_utf16().collect()).collect();
    copy.sort();
    copy
}

#[derive(Clone, PartialEq, Eq)]
struct BigUint {
    limbs: Vec<u32>,
}

impl BigUint {
    fn zero() -> Self {
        Self { limbs: Vec::new() }
    }

    fn from_u64(value: u64) -> Self {
        if value == 0 {
            return Self::zero();
        }
        let lo = value as u32;
        let hi = (value >> 32) as u32;
        if hi == 0 {
            Self { limbs: vec![lo] }
        } else {
            Self { limbs: vec![lo, hi] }
        }
    }

    fn from_usize(value: usize) -> Self {
        Self::from_u64(value as u64)
    }

    fn is_zero(&self) -> bool {
        self.limbs.is_empty()
    }

    fn trim(&mut self) {
        while self.limbs.last() == Some(&0) {
            self.limbs.pop();
        }
    }

    fn bit_len(&self) -> usize {
        let Some(&top) = self.limbs.last() else {
            return 0;
        };
        (self.limbs.len() - 1) * 32 + (32 - top.leading_zeros() as usize)
    }

    fn get_bit(&self, bit: usize) -> bool {
        let limb_idx = bit / 32;
        let bit_idx = bit % 32;
        self.limbs.get(limb_idx).is_some_and(|limb| ((limb >> bit_idx) & 1) != 0)
    }

    fn set_bit(&mut self, bit: usize) {
        let limb_idx = bit / 32;
        let bit_idx = bit % 32;
        if limb_idx >= self.limbs.len() {
            self.limbs.resize(limb_idx + 1, 0);
        }
        self.limbs[limb_idx] |= 1u32 << bit_idx;
    }

    fn shl1_add_bit(&mut self, bit: bool) {
        let mut carry = u32::from(bit);
        for limb in &mut self.limbs {
            let next = (*limb >> 31) & 1;
            *limb = (*limb << 1) | carry;
            carry = next;
        }
        if carry != 0 {
            self.limbs.push(carry);
        }
    }

    fn add(&self, other: &Self) -> Self {
        let len = self.limbs.len().max(other.limbs.len());
        let mut out = Vec::with_capacity(len + 1);
        let mut carry = 0u64;
        for i in 0..len {
            let a = u64::from(*self.limbs.get(i).unwrap_or(&0));
            let b = u64::from(*other.limbs.get(i).unwrap_or(&0));
            let sum = a + b + carry;
            out.push(sum as u32);
            carry = sum >> 32;
        }
        if carry != 0 {
            out.push(carry as u32);
        }
        let mut res = Self { limbs: out };
        res.trim();
        res
    }

    fn sub(&self, other: &Self) -> Self {
        let mut out = Vec::with_capacity(self.limbs.len());
        let mut borrow = 0i64;
        for i in 0..self.limbs.len() {
            let a = i64::from(self.limbs[i]);
            let b = i64::from(*other.limbs.get(i).unwrap_or(&0));
            let mut diff = a - b - borrow;
            if diff < 0 {
                diff += 1i64 << 32;
                borrow = 1;
            } else {
                borrow = 0;
            }
            out.push(diff as u32);
        }
        let mut res = Self { limbs: out };
        res.trim();
        res
    }

    fn mul(&self, other: &Self) -> Self {
        if self.is_zero() || other.is_zero() {
            return Self::zero();
        }
        let mut out = vec![0u32; self.limbs.len() + other.limbs.len()];
        for (i, &a) in self.limbs.iter().enumerate() {
            let mut carry = 0u64;
            for (j, &b) in other.limbs.iter().enumerate() {
                let prod = u64::from(a) * u64::from(b) + u64::from(out[i + j]) + carry;
                out[i + j] = prod as u32;
                carry = prod >> 32;
            }
            out[i + other.limbs.len()] = (u64::from(out[i + other.limbs.len()]) + carry) as u32;
        }
        let mut res = Self { limbs: out };
        res.trim();
        res
    }

    fn div_rem(&self, divisor: &Self) -> (Self, Self) {
        debug_assert!(!divisor.is_zero());
        if self < divisor {
            return (Self::zero(), self.clone());
        }
        let mut q = Self::zero();
        let mut r = Self::zero();
        for bit in (0..self.bit_len()).rev() {
            r.shl1_add_bit(self.get_bit(bit));
            if &r >= divisor {
                r = r.sub(divisor);
                q.set_bit(bit);
            }
        }
        q.trim();
        r.trim();
        (q, r)
    }

    fn to_f64_round_even(&self) -> f64 {
        let bits = self.bit_len();
        if bits == 0 {
            return 0.0;
        }
        if bits <= 53 {
            let lo = u64::from(*self.limbs.first().unwrap_or(&0));
            let hi = u64::from(*self.limbs.get(1).unwrap_or(&0));
            return (lo | (hi << 32)) as f64;
        }
        let shift = bits - 53;
        let mut mantissa = 0u64;
        for bit in (shift..bits).rev() {
            mantissa = (mantissa << 1) | u64::from(self.get_bit(bit));
        }
        let half = self.get_bit(shift - 1);
        let sticky = (0..shift - 1).any(|bit| self.get_bit(bit));
        let mut exp = (bits - 1) as i32;
        if half && (sticky || (mantissa & 1) == 1) {
            mantissa += 1;
            if mantissa == (1u64 << 53) {
                mantissa >>= 1;
                exp += 1;
            }
        }
        if exp > 1023 {
            return f64::INFINITY;
        }
        let biased = ((exp + 1023) as u64) << 52;
        let frac = mantissa & ((1u64 << 52) - 1);
        f64::from_bits(biased | frac)
    }

    fn to_json_value(&self) -> Value {
        let bits = self.bit_len();
        if bits <= 53 {
            let lo = u64::from(*self.limbs.first().unwrap_or(&0));
            let hi = u64::from(*self.limbs.get(1).unwrap_or(&0));
            return Value::from(lo | (hi << 32));
        }
        let f = self.to_f64_round_even();
        serde_json::Number::from_f64(f).map(Value::Number).unwrap_or(Value::Null)
    }
}

impl Ord for BigUint {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        self.limbs
            .len()
            .cmp(&other.limbs.len())
            .then_with(|| {
                for i in (0..self.limbs.len()).rev() {
                    let ord = self.limbs[i].cmp(&other.limbs[i]);
                    if ord != std::cmp::Ordering::Equal {
                        return ord;
                    }
                }
                std::cmp::Ordering::Equal
            })
    }
}

impl PartialOrd for BigUint {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}

#[derive(Clone)]
struct Rat {
    n: BigUint,
    d: BigUint,
}

fn redundancy(combo: &[Candidate]) -> Rat {
    if combo.len() < 2 {
        return Rat { n: BigUint::zero(), d: BigUint::from_u64(1) };
    }
    let mut sum_n = BigUint::zero();
    let mut sum_d = BigUint::from_u64(1);
    let mut pairs = 0u64;
    for left in 0..combo.len() {
        for right in left + 1..combo.len() {
            let part = jaccard(&combo[left].tokens, &combo[right].tokens);
            let num_left = sum_n.mul(&part.d);
            let num_right = part.n.mul(&sum_d);
            sum_n = num_left.add(&num_right);
            sum_d = sum_d.mul(&part.d);
            let divisor = gcd(sum_n.clone(), sum_d.clone());
            sum_n = sum_n.div_rem(&divisor).0;
            sum_d = sum_d.div_rem(&divisor).0;
            pairs += 1;
        }
    }
    reduce(sum_n, BigUint::from_u64(pairs).mul(&sum_d))
}

fn jaccard(left: &[String], right: &[String]) -> Rat {
    let a: HashSet<&String> = left.iter().collect();
    let b: HashSet<&String> = right.iter().collect();
    if a.is_empty() && b.is_empty() {
        return Rat { n: BigUint::from_u64(1), d: BigUint::from_u64(1) };
    }
    let inter = a.intersection(&b).count();
    let union = a.len() + b.len() - inter;
    if union == 0 {
        Rat { n: BigUint::zero(), d: BigUint::from_u64(1) }
    } else {
        Rat { n: BigUint::from_usize(inter), d: BigUint::from_usize(union) }
    }
}

fn reduce(n: BigUint, d: BigUint) -> Rat {
    let divisor = gcd(n.clone(), d.clone());
    Rat {
        n: n.div_rem(&divisor).0,
        d: d.div_rem(&divisor).0,
    }
}

fn gcd(mut a: BigUint, mut b: BigUint) -> BigUint {
    while !b.is_zero() {
        let (_, next) = a.div_rem(&b);
        a = b;
        b = next;
    }
    if a.is_zero() { BigUint::from_u64(1) } else { a }
}

fn compare_rat(left: &Rat, right: &Rat) -> std::cmp::Ordering {
    left.n.mul(&right.d).cmp(&right.n.mul(&left.d))
}

fn ascii_tokens(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    for byte in text.bytes() {
        let folded = if (b'A'..=b'Z').contains(&byte) { byte + 32 } else { byte };
        if folded.is_ascii_alphanumeric() {
            current.push(folded as char);
        } else if !current.is_empty() {
            out.push(std::mem::take(&mut current));
        }
    }
    if !current.is_empty() {
        out.push(current);
    }
    out
}
