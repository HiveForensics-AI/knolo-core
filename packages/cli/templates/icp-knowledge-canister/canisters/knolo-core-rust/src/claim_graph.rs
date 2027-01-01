//! The claim graph at the end of a V1-V3 pack.
//!
//! TypeScript reads the graph, puts it in one order and hashes that text when
//! it migrates the pack, so the text has to come out the same here.

use std::collections::{BTreeMap, HashMap};

use crate::pack_json::PackJson;
use crate::KnoloError;

const MAX_LABEL_UNITS: usize = 200;

type Units = Vec<u16>;

struct Node {
    id: Units,
    label: Units,
    props: Option<PackJson>,
}

struct Edge {
    id: Units,
    from: Units,
    predicate: Units,
    to: Units,
    evidence: Option<Vec<f64>>,
    actor: Option<Units>,
    timestamp: Option<f64>,
}

struct Graph {
    nodes: Vec<Node>,
    edges: Vec<Edge>,
}

/// Finds the claim graph among the sections after the blocks, as stored.
/// Bytes that are not a section TypeScript knows are ignored, as it does.
pub(crate) fn trailing_claims(mut bytes: &[u8]) -> Result<Option<String>, KnoloError> {
    let mut semantic_seen = false;
    loop {
        let Some(section) = take_section(&mut bytes) else {
            return Ok(None);
        };
        let text = String::from_utf8_lossy(section);
        let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
        let Ok(value) = PackJson::parse(text) else {
            return Ok(None);
        };
        if !semantic_seen && is_semantic(&value) {
            semantic_seen = true;
            take_section(&mut bytes)
                .ok_or_else(|| KnoloError::InvalidPack("truncated semantic section".into()))?;
            continue;
        }
        return Ok(read_graph(&value).map(|_| text.to_string()));
    }
}

/// Whether TypeScript accepts the value as a claim graph.
pub(crate) fn is_claim_graph(value: &PackJson) -> bool {
    read_graph(value).is_some()
}

/// The text TypeScript writes for a stored claim graph.
pub(crate) fn canonical_claims(text: &str) -> Result<String, KnoloError> {
    let stored = PackJson::parse(text)?;
    let mut graph = read_graph(&stored)
        .ok_or_else(|| KnoloError::InvalidPack("invalid claim graph".into()))?;
    graph.nodes.sort_by(|left, right| left.id.cmp(&right.id));
    graph.edges.sort_by(|left, right| left.id.cmp(&right.id));

    let labels = label_index(&graph.nodes, &stored)?;
    let outgoing = edge_index(&graph.edges, |edge| &edge.from);
    let incoming = edge_index(&graph.edges, |edge| &edge.to);
    let index = object([
        ("labelToId", labels),
        ("out", outgoing),
        ("in", incoming),
    ]);
    let nodes = graph.nodes.into_iter().map(write_node).collect();
    let edges = graph.edges.into_iter().map(write_edge).collect();
    Ok(object([
        ("version", PackJson::Number(1.0)),
        ("nodes", PackJson::Array(nodes)),
        ("edges", PackJson::Array(edges)),
        ("index", index),
    ])
    .stringify())
}

fn take_section<'a>(bytes: &mut &'a [u8]) -> Option<&'a [u8]> {
    let length = u32::from_le_bytes(bytes.get(..4)?.try_into().ok()?) as usize;
    let section = bytes[4..].get(..length)?;
    *bytes = &bytes[4 + length..];
    Some(section)
}

fn is_semantic(value: &PackJson) -> bool {
    let vectors = value.get("blocks").and_then(|blocks| blocks.get("vectors"));
    let is_number = |key| {
        vectors
            .and_then(|vectors| vectors.get(key))
            .and_then(PackJson::as_number)
            .is_some()
    };
    value.get("version").and_then(PackJson::as_number) == Some(1.0)
        && value.get("encoding").and_then(PackJson::as_string).as_deref() == Some("int8_l2norm")
        && is_number("byteOffset")
        && is_number("length")
}

fn read_graph(value: &PackJson) -> Option<Graph> {
    if value.get("version")?.as_number()? != 1.0 {
        return None;
    }
    let nodes = value.get("nodes")?.as_array()?;
    let edges = value.get("edges")?.as_array()?;
    Some(Graph {
        nodes: nodes.iter().map(read_node).collect::<Option<_>>()?,
        edges: edges.iter().map(read_edge).collect::<Option<_>>()?,
    })
}

fn read_node(value: &PackJson) -> Option<Node> {
    let props = value.get("props");
    if props.is_some_and(|props| !is_string_map(props)) {
        return None;
    }
    Some(Node {
        id: units(value.get("id")?)?,
        label: units(value.get("label")?)?,
        props: props.cloned(),
    })
}

fn read_edge(value: &PackJson) -> Option<Edge> {
    let evidence = match value.get("evidence") {
        Some(items) => Some(block_ids(items.as_array()?)),
        None => None,
    };
    let actor = match value.get("actor") {
        Some(actor) => Some(units(actor)?),
        None => None,
    };
    let timestamp = match value.get("ts") {
        Some(timestamp) => Some(timestamp.as_number().filter(|timestamp| {
            timestamp.is_finite() && !(*timestamp == 0.0 && timestamp.is_sign_negative())
        })?),
        None => None,
    };
    Some(Edge {
        id: units(value.get("id")?)?,
        from: units(value.get("from")?)?,
        predicate: units(value.get("p")?)?,
        to: units(value.get("to")?)?,
        evidence,
        actor,
        timestamp,
    })
}

fn units(value: &PackJson) -> Option<Units> {
    match value {
        PackJson::String(units) => Some(units.clone()),
        _ => None,
    }
}

fn is_string_map(value: &PackJson) -> bool {
    match value {
        PackJson::Object(entries) => entries
            .iter()
            .all(|(_, item)| matches!(item, PackJson::String(_))),
        _ => false,
    }
}

/// The block ids in the list, in ascending order and once each.
fn block_ids(items: &[PackJson]) -> Vec<f64> {
    const MAX_SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;
    let mut ids: Vec<f64> = items
        .iter()
        .filter_map(PackJson::as_number)
        .filter(|id| id.fract() == 0.0 && (0.0..=MAX_SAFE_INTEGER).contains(id))
        .collect();
    ids.sort_by(f64::total_cmp);
    ids.dedup();
    ids
}

fn object<const N: usize>(entries: [(&str, PackJson); N]) -> PackJson {
    PackJson::object(
        entries
            .into_iter()
            .map(|(key, value)| (key.encode_utf16().collect(), value))
            .collect(),
    )
}

fn push(entries: &mut Vec<(Units, PackJson)>, key: &str, value: PackJson) {
    entries.push((key.encode_utf16().collect(), value));
}

fn write_node(node: Node) -> PackJson {
    let mut entries = Vec::new();
    push(&mut entries, "id", PackJson::String(node.id));
    push(&mut entries, "label", PackJson::String(node.label));
    if let Some(props) = node.props {
        push(&mut entries, "props", props);
    }
    PackJson::Object(entries)
}

fn write_edge(edge: Edge) -> PackJson {
    let list = |ids: Vec<f64>| PackJson::Array(ids.into_iter().map(PackJson::Number).collect());
    let stored_evidence = edge.evidence.is_some();
    let evidence = list(edge.evidence.unwrap_or_default());
    let mut entries = Vec::new();
    push(&mut entries, "id", PackJson::String(edge.id));
    push(&mut entries, "from", PackJson::String(edge.from));
    push(&mut entries, "p", PackJson::String(edge.predicate));
    push(&mut entries, "to", PackJson::String(edge.to));
    // TypeScript adds a missing list to the end of the object.
    if stored_evidence {
        push(&mut entries, "evidence", evidence.clone());
    }
    if let Some(actor) = edge.actor {
        push(&mut entries, "actor", PackJson::String(actor));
    }
    if let Some(timestamp) = edge.timestamp {
        push(&mut entries, "ts", PackJson::Number(timestamp));
    }
    if !stored_evidence {
        push(&mut entries, "evidence", evidence);
    }
    PackJson::Object(entries)
}

fn edge_index(edges: &[Edge], endpoint: impl Fn(&Edge) -> &Units) -> PackJson {
    let mut order = Vec::new();
    let mut lists: BTreeMap<&Units, Vec<PackJson>> = BTreeMap::new();
    for edge in edges {
        let key = endpoint(edge);
        let list = lists.entry(key).or_insert_with(|| {
            order.push(key.clone());
            Vec::new()
        });
        list.push(PackJson::String(edge.id.clone()));
    }
    PackJson::object(
        order
            .into_iter()
            .map(|key| {
                let list = lists.remove(&key).unwrap_or_default();
                (key, PackJson::Array(list))
            })
            .collect(),
    )
}

/// Maps each normalised label to its node. A label outside ASCII needs Unicode
/// tables this crate does not have, so its key comes from the stored index, and
/// only if that leaves no doubt. The nodes are sorted by id.
fn label_index(nodes: &[Node], stored: &PackJson) -> Result<PackJson, KnoloError> {
    let mut stored_keys: HashMap<&Units, Vec<&Units>> = HashMap::new();
    let labels = stored.get("index").and_then(|index| index.get("labelToId"));
    if let Some(PackJson::Object(entries)) = labels {
        for (key, id) in entries {
            if let PackJson::String(id) = id {
                stored_keys.entry(id).or_default().push(key);
            }
        }
    }
    let shares_id = |place: usize| {
        let same = |other: usize| nodes.get(other).is_some_and(|node| node.id == nodes[place].id);
        same(place + 1) || place > 0 && same(place - 1)
    };
    let mut entries = Vec::with_capacity(nodes.len());
    for (place, node) in nodes.iter().enumerate() {
        let key = match (normalize_ascii_label(&node.label), stored_keys.get(&node.id)) {
            (Some(key), _) => key,
            (None, Some(keys)) if keys.len() == 1 && !shares_id(place) => keys[0].clone(),
            _ => {
                return Err(KnoloError::InvalidPack(format!(
                    "the claim index has no single entry for the label {:?}",
                    String::from_utf16_lossy(&node.label)
                )))
            }
        };
        entries.push((key, PackJson::String(node.id.clone())));
    }
    Ok(PackJson::object(entries))
}

/// `normalizeClaimLabel` of the TypeScript runtime for an ASCII label.
fn normalize_ascii_label(label: &[u16]) -> Option<Units> {
    let label = String::from_utf16(label).ok().filter(|label| label.is_ascii())?;
    let words = label
        .to_ascii_lowercase()
        .replace(|item: char| !item.is_ascii_alphanumeric() && item != '-', " ");
    let mut key = words.split_ascii_whitespace().collect::<Vec<_>>().join(" ");
    key.truncate(MAX_LABEL_UNITS);
    Some(key.trim_end().encode_utf16().collect())
}
