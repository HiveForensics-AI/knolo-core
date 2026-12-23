//! Breadth-first closure over (node, frontier) states.
//! The arriving relation replaces the frontier. The first reach is the canonical witness.

use std::collections::{HashMap, HashSet};

use crate::kar::json::{digest_json, utf16_cmp, Json};
use crate::kar::model::{
    build_indexes, empty_frontiers, frontier_list_mut, frontiers_json, group, Binding, Graph,
    Indexes, Plan, FRONTIERS,
};

enum GroupLookup<'a, T> {
    Slice(&'a [(String, Vec<T>)]),
    Map(HashMap<&'a str, &'a [T]>),
}

impl<'a, T> GroupLookup<'a, T> {
    fn new(groups: &'a [(String, Vec<T>)]) -> Self {
        if groups.len() <= 16 {
            Self::Slice(groups)
        } else {
            let mut map = HashMap::with_capacity(groups.len());
            for (key, value) in groups {
                map.entry(key.as_str()).or_insert(value.as_slice());
            }
            Self::Map(map)
        }
    }

    fn get(&self, key: &str) -> &'a [T] {
        match self {
            Self::Slice(groups) => group(groups, key),
            Self::Map(map) => map.get(key).copied().unwrap_or(&[]),
        }
    }
}

#[derive(Debug, Clone)]
pub struct PathStep {
    pub node: String,
    pub relation: Option<String>,
}

#[derive(Debug, Clone)]
pub struct Witness {
    pub evidence_id: String,
    pub frontier: String,
    pub anchor_id: Option<String>,
    pub path: Vec<PathStep>,
}

#[derive(Debug, Clone)]
pub struct Admission {
    pub evidence_id: String,
    pub frontier: String,
    pub applicable: bool,
    pub requirements: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct ClosureSuccess {
    pub frontiers: Vec<(String, Vec<String>)>,
    pub witnesses: Vec<Witness>,
    pub admissions: Vec<Admission>,
}

struct State {
    node_id: String,
    frontier: String,
    depth: i64,
    anchor_id: String,
    parent: Option<usize>,
    arriving_relation_id: Option<String>,
}

pub fn close_frontiers(
    graph: &Graph,
    plan: &Plan,
    anchors: &[String],
    indexes: Option<&Indexes>,
) -> Result<ClosureSuccess, ()> {
    let bounds = &plan.bounds;
    if graph.bindings.len() as i64 > bounds.max_evidence_bindings
        || anchors.len() as i64 > bounds.max_anchor_nodes
        || anchors.len() as i64 > bounds.max_closure_nodes
    {
        return Err(());
    }
    let owned;
    let resolved = if let Some(indexes) = indexes {
        indexes
    } else {
        owned = build_indexes(graph);
        &owned
    };
    let relations_by_from = GroupLookup::new(&resolved.relations_by_from);
    let bindings_by_node = GroupLookup::new(&resolved.bindings_by_node);
    let bindings_by_evidence = GroupLookup::new(&resolved.bindings_by_evidence);
    let mut frontier_by_relation: HashMap<&str, &str> =
        HashMap::with_capacity(plan.frontier_map.len());
    for (symbol, label) in &plan.frontier_map {
        frontier_by_relation
            .entry(symbol.as_str())
            .or_insert(label.as_str());
    }
    let mut frontiers = empty_frontiers();
    let mut members: HashMap<String, HashSet<String>> = FRONTIERS
        .iter()
        .map(|frontier| ((*frontier).to_string(), HashSet::new()))
        .collect();
    let mut witnesses = Vec::new();
    let mut witness_keys: HashSet<(String, String)> = HashSet::new();
    let mut admissions = Vec::new();
    let mut states = Vec::new();
    let mut seen_states: HashSet<(String, String)> = HashSet::new();
    let mut seen_nodes: HashSet<String> = HashSet::new();
    let mut edges: i64 = 0;
    let mut current = Vec::new();
    for node_id in anchors {
        let index = states.len();
        seen_states.insert((node_id.clone(), String::new()));
        seen_nodes.insert(node_id.clone());
        states.push(State {
            node_id: node_id.clone(),
            frontier: String::new(),
            depth: 0,
            anchor_id: node_id.clone(),
            parent: None,
            arriving_relation_id: None,
        });
        current.push(index);
    }

    loop {
        if current.is_empty() {
            break;
        }
        let mut next = Vec::new();
        for state_index in &current {
            let state_depth = states[*state_index].depth;
            let state_node = states[*state_index].node_id.clone();
            let state_anchor = states[*state_index].anchor_id.clone();
            if state_depth >= plan.depth {
                continue;
            }
            for relation in relations_by_from.get(state_node.as_str()) {
                let Some(&label) = frontier_by_relation.get(relation.relation.as_str()) else {
                    continue;
                };
                if edges + 1 > bounds.max_closure_edges {
                    return Err(());
                }
                edges += 1;
                let key = (relation.to.clone(), label.to_string());
                if seen_states.contains(&key) {
                    continue;
                }
                if !seen_nodes.contains(&relation.to) {
                    if seen_nodes.len() as i64 + 1 > bounds.max_closure_nodes {
                        return Err(());
                    }
                    seen_nodes.insert(relation.to.clone());
                }
                seen_states.insert(key);
                let index = states.len();
                states.push(State {
                    node_id: relation.to.clone(),
                    frontier: label.to_string(),
                    depth: state_depth + 1,
                    anchor_id: state_anchor.clone(),
                    parent: Some(*state_index),
                    arriving_relation_id: Some(relation.id.clone()),
                });
                next.push(index);
            }
        }
        next.sort_by(|left, right| {
            let frontier_order = utf16_cmp(&states[*left].frontier, &states[*right].frontier);
            if frontier_order != std::cmp::Ordering::Equal {
                return frontier_order;
            }
            utf16_cmp(&states[*left].node_id, &states[*right].node_id)
        });
        for state_index in &next {
            if admit(
                *state_index,
                &states,
                &bindings_by_node,
                plan,
                &mut frontiers,
                &mut members,
                &mut witnesses,
                &mut witness_keys,
                &mut admissions,
            )
            .is_err()
            {
                return Err(());
            }
        }
        current = next;
    }

    if let Some(lexical) = &plan.lexical {
        let mut seen_ids: HashSet<&str> = HashSet::new();
        let mut ids = Vec::new();
        for evidence_id in &lexical.evidence_ids {
            if seen_ids.insert(evidence_id.as_str()) {
                ids.push(evidence_id.clone());
            }
        }
        ids.sort_by(|left, right| utf16_cmp(left, right));
        for evidence_id in ids {
            let bucket = members
                .entry(lexical.frontier.clone())
                .or_insert_with(HashSet::new);
            if bucket.contains(&evidence_id) {
                continue;
            }
            if bucket.len() as i64 + 1 > bounds.max_frontier_evidence {
                return Err(());
            }
            bucket.insert(evidence_id.clone());
            if let Some(list) = frontier_list_mut(&mut frontiers, &lexical.frontier) {
                list.push(evidence_id.clone());
            }
            witnesses.push(Witness {
                evidence_id: evidence_id.clone(),
                frontier: lexical.frontier.clone(),
                anchor_id: None,
                path: Vec::new(),
            });
            let related = bindings_by_evidence.get(evidence_id.as_str());
            if related.is_empty() {
                admissions.push(Admission {
                    evidence_id,
                    frontier: lexical.frontier.clone(),
                    applicable: true,
                    requirements: Vec::new(),
                });
            } else {
                for binding in related {
                    let ok = applicable(binding, plan);
                    admissions.push(Admission {
                        evidence_id: evidence_id.clone(),
                        frontier: lexical.frontier.clone(),
                        applicable: ok,
                        requirements: if ok {
                            binding.requirements.clone()
                        } else {
                            Vec::new()
                        },
                    });
                }
            }
        }
    }

    for (_, ids) in &mut frontiers {
        ids.sort_by(|left, right| utf16_cmp(left, right));
    }
    witnesses.sort_by(witness_order);
    Ok(ClosureSuccess {
        frontiers,
        witnesses,
        admissions,
    })
}

fn admit(
    state_index: usize,
    states: &[State],
    bindings_by_node: &GroupLookup<'_, Binding>,
    plan: &Plan,
    frontiers: &mut Vec<(String, Vec<String>)>,
    members: &mut HashMap<String, HashSet<String>>,
    witnesses: &mut Vec<Witness>,
    witness_keys: &mut HashSet<(String, String)>,
    admissions: &mut Vec<Admission>,
) -> Result<(), ()> {
    let frontier = states[state_index].frontier.clone();
    if frontier.is_empty() {
        return Ok(());
    }
    let node_id = states[state_index].node_id.clone();
    for binding in bindings_by_node.get(node_id.as_str()) {
        let bucket = members
            .entry(frontier.clone())
            .or_insert_with(HashSet::new);
        if !bucket.contains(&binding.evidence_id) {
            if bucket.len() as i64 + 1 > plan.bounds.max_frontier_evidence {
                return Err(());
            }
            bucket.insert(binding.evidence_id.clone());
            if let Some(list) = frontier_list_mut(frontiers, &frontier) {
                list.push(binding.evidence_id.clone());
            }
        }
        let key = (frontier.clone(), binding.evidence_id.clone());
        if witness_keys.insert(key) {
            witnesses.push(Witness {
                evidence_id: binding.evidence_id.clone(),
                frontier: frontier.clone(),
                anchor_id: Some(states[state_index].anchor_id.clone()),
                path: materialize_path(states, state_index),
            });
        }
        let ok = applicable(binding, plan);
        admissions.push(Admission {
            evidence_id: binding.evidence_id.clone(),
            frontier: frontier.clone(),
            applicable: ok,
            requirements: if ok {
                binding.requirements.clone()
            } else {
                Vec::new()
            },
        });
    }
    Ok(())
}

fn materialize_path(states: &[State], state_index: usize) -> Vec<PathStep> {
    let mut chain = Vec::new();
    let mut cursor = Some(state_index);
    while let Some(index) = cursor {
        chain.push(index);
        cursor = states[index].parent;
    }
    chain.reverse();
    let mut path = vec![PathStep {
        node: states[chain[0]].node_id.clone(),
        relation: None,
    }];
    for index in chain.into_iter().skip(1) {
        path.push(PathStep {
            node: states[index].node_id.clone(),
            relation: states[index].arriving_relation_id.clone(),
        });
    }
    path
}

fn applicable(binding: &Binding, plan: &Plan) -> bool {
    if binding.unauthorized {
        return false;
    }
    if let Some(min_authority) = plan.min_authority {
        match binding.authority {
            Some(authority) if authority >= min_authority => {}
            _ => return false,
        }
    }
    if let Some(valid_from) = &binding.valid_from {
        if utf16_cmp(&plan.as_of, valid_from) == std::cmp::Ordering::Less {
            return false;
        }
    }
    if let Some(valid_until) = &binding.valid_until {
        if utf16_cmp(&plan.as_of, valid_until) != std::cmp::Ordering::Less {
            return false;
        }
    }
    true
}

fn witness_order(left: &Witness, right: &Witness) -> std::cmp::Ordering {
    let frontier = utf16_cmp(&left.frontier, &right.frontier);
    if frontier != std::cmp::Ordering::Equal {
        return frontier;
    }
    let evidence = utf16_cmp(&left.evidence_id, &right.evidence_id);
    if evidence != std::cmp::Ordering::Equal {
        return evidence;
    }
    utf16_cmp(
        left.anchor_id.as_deref().unwrap_or(""),
        right.anchor_id.as_deref().unwrap_or(""),
    )
}

pub fn frontier_root(frontiers: &[(String, Vec<String>)]) -> String {
    digest_json(&frontiers_json(frontiers))
}

pub fn frontier_witness_root(witnesses: &[Witness]) -> String {
    digest_json(&Json::Array(witnesses.iter().map(witness_json).collect()))
}

pub fn witness_json(witness: &Witness) -> Json {
    Json::object(vec![
        (
            "anchorId",
            witness
                .anchor_id
                .clone()
                .map(Json::String)
                .unwrap_or(Json::Null),
        ),
        ("evidenceId", Json::String(witness.evidence_id.clone())),
        ("frontier", Json::String(witness.frontier.clone())),
        (
            "path",
            Json::Array(witness.path.iter().map(path_json).collect()),
        ),
    ])
}

fn path_json(step: &PathStep) -> Json {
    let mut pairs = vec![("node".to_string(), Json::String(step.node.clone()))];
    if let Some(relation) = &step.relation {
        pairs.push(("relation".to_string(), Json::String(relation.clone())));
    }
    Json::Object(pairs)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::kar::model::{AnchorSpec, Bounds, Lexical, Relation};
    use std::time::Instant;

    #[test]
    fn close_frontiers_scales_linearly_for_large_star_and_lexical_sets() {
        let count: usize = 3_500;
        let mut nodes = vec!["anchor".to_string()];
        nodes.extend((0..count).map(|i| format!("n{i}")));
        let relations: Vec<Relation> = (0..count)
            .map(|i| Relation {
                id: format!("r{i}"),
                from: "anchor".to_string(),
                relation: "permits".to_string(),
                to: format!("n{i}"),
            })
            .collect();
        let bindings: Vec<Binding> = (0..count)
            .map(|i| Binding {
                id: format!("b{i}"),
                node_id: format!("n{i}"),
                evidence_id: format!("ev{i}"),
                requirements: vec!["req".to_string()],
                authority: None,
                unauthorized: false,
                valid_from: None,
                valid_until: None,
                provenance: None,
            })
            .collect();
        let lexical_ids: Vec<String> = (0..count).map(|i| format!("lex{i}")).collect();

        let graph = Graph {
            knowledge_root: format!("sha256-{}", "0".repeat(64)),
            producer: "test".to_string(),
            note: None,
            nodes,
            relations,
            bindings,
        };
        let indexes = build_indexes(&graph);
        let plan = Plan {
            anchor: AnchorSpec::Supplied { witness: Vec::new() },
            frontier_map: vec![("permits".to_string(), "F_S".to_string())],
            depth: 1,
            cardinality_bound: 8,
            coverage_mode: "requirements".to_string(),
            requirements: crate::kar::model::FRONTIERS
                .iter()
                .map(|f| ((*f).to_string(), Vec::new()))
                .collect(),
            floors: crate::kar::model::FRONTIERS
                .iter()
                .map(|f| ((*f).to_string(), "0".to_string()))
                .collect(),
            profile: "minimum-cover".to_string(),
            as_of: "2026-06-01".to_string(),
            min_authority: None,
            bounds: Bounds {
                max_anchor_nodes: 8,
                max_closure_nodes: count as i64 + 10,
                max_closure_edges: count as i64 + 10,
                max_frontier_evidence: (count * 2) as i64 + 10,
                max_requirements_per_frontier: 8,
                max_evidence_bindings: count as i64 + 10,
                max_cover_visits: 1000,
            },
            lexical: Some(Lexical {
                frontier: "F_O".to_string(),
                evidence_ids: lexical_ids,
            }),
        };

        let start = Instant::now();
        let closed = close_frontiers(&graph, &plan, &["anchor".to_string()], Some(&indexes))
            .expect("closure should succeed");
        let elapsed = start.elapsed();

        let f_s = closed.frontiers.iter().find(|(k, _)| k == "F_S").unwrap();
        let f_o = closed.frontiers.iter().find(|(k, _)| k == "F_O").unwrap();
        assert_eq!(f_s.1.len(), count);
        assert_eq!(f_o.1.len(), count);
        assert!(
            elapsed.as_millis() < 4_000,
            "close_frontiers took {}ms for {count} star/lexical items (expected linear < 4000ms)",
            elapsed.as_millis()
        );
    }

    #[test]
    fn close_frontiers_avoids_nul_delimiter_collision_in_witness_keys() {
        let graph = Graph {
            knowledge_root: format!("sha256-{}", "0".repeat(64)),
            producer: "test".to_string(),
            note: None,
            nodes: vec!["anchor".to_string(), "n1".to_string(), "n2".to_string()],
            relations: vec![
                Relation {
                    id: "r1".to_string(),
                    from: "anchor".to_string(),
                    relation: "rel1".to_string(),
                    to: "n1".to_string(),
                },
                Relation {
                    id: "r2".to_string(),
                    from: "anchor".to_string(),
                    relation: "rel2".to_string(),
                    to: "n2".to_string(),
                },
            ],
            bindings: vec![
                Binding {
                    id: "b1".to_string(),
                    node_id: "n1".to_string(),
                    evidence_id: "x\0y".to_string(),
                    requirements: vec!["req".to_string()],
                    authority: None,
                    unauthorized: false,
                    valid_from: None,
                    valid_until: None,
                    provenance: None,
                },
                Binding {
                    id: "b2".to_string(),
                    node_id: "n2".to_string(),
                    evidence_id: "y".to_string(),
                    requirements: vec!["req".to_string()],
                    authority: None,
                    unauthorized: false,
                    valid_from: None,
                    valid_until: None,
                    provenance: None,
                },
            ],
        };
        let plan = Plan {
            anchor: AnchorSpec::Supplied { witness: Vec::new() },
            frontier_map: vec![
                ("rel1".to_string(), "F".to_string()),
                ("rel2".to_string(), "F\0x".to_string()),
            ],
            depth: 1,
            cardinality_bound: 8,
            coverage_mode: "requirements".to_string(),
            requirements: crate::kar::model::FRONTIERS
                .iter()
                .map(|f| ((*f).to_string(), Vec::new()))
                .collect(),
            floors: crate::kar::model::FRONTIERS
                .iter()
                .map(|f| ((*f).to_string(), "0".to_string()))
                .collect(),
            profile: "minimum-cover".to_string(),
            as_of: "2026-06-01".to_string(),
            min_authority: None,
            bounds: Bounds {
                max_anchor_nodes: 8,
                max_closure_nodes: 32,
                max_closure_edges: 32,
                max_frontier_evidence: 16,
                max_requirements_per_frontier: 8,
                max_evidence_bindings: 16,
                max_cover_visits: 1000,
            },
            lexical: None,
        };
        let closed = close_frontiers(&graph, &plan, &["anchor".to_string()], None)
            .expect("closure should succeed");
        assert_eq!(closed.witnesses.len(), 2);
        assert!(closed
            .witnesses
            .iter()
            .any(|w| w.frontier == "F" && w.evidence_id == "x\0y"));
        assert!(closed
            .witnesses
            .iter()
            .any(|w| w.frontier == "F\0x" && w.evidence_id == "y"));
    }
}
