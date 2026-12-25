//! Reject VQF-1 bodies that are not the canonical encoding of their payload.
//!
//! KIP-0027 gives every logical payload exactly one body per source-span flag,
//! and requires readers to refuse the others. Without this check one state root
//! can be served by many different files. The decoder has already validated the
//! body, so this pass only looks at the choices an encoder is free to get wrong:
//! table contents, inline or referenced strings, and blob or source-span bytes.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use super::{CborValue, KnoloError, KnowledgeEventV1, KnowledgeObjectV1, VqfReader};

/// A blob ordinal grows by one byte at each of these values.
const ORDINAL_BOUNDARIES: [usize; 3] = [1 << 7, 1 << 14, 1 << 21];

/// Where a chunk's bytes start inside a source blob.
#[derive(Clone, Copy, PartialEq)]
struct Span {
    blob: usize,
    offset: usize,
}

pub(crate) fn require_canonical_object_body(
    body: &[u8],
    objects: &[KnowledgeObjectV1],
) -> Result<(), KnoloError> {
    let mut walk = Walk(VqfReader::new(body));
    walk.0.byte()?;
    let uses_spans = walk.0.byte()? == 1;
    let (digest_count, strings) = walk.tables()?;
    let blob_count = walk.number()?;
    for _ in 0..blob_count {
        walk.field()?;
    }
    walk.number()?;
    let mut digests = BTreeSet::new();
    let mut references = Vec::with_capacity(objects.len());
    let mut ordinals = Vec::with_capacity(objects.len());
    let mut spans = Vec::with_capacity(objects.len());
    for _ in objects {
        digests.insert(walk.number()?);
        references.push(walk.string_is_reference()?);
        let is_span = walk.0.byte()? == 1;
        let blob = walk.number()?;
        ordinals.push(blob);
        spans.push(if is_span {
            let offset = walk.number()?;
            walk.number()?;
            Some(Span { blob, offset })
        } else {
            None
        });
        walk.field()?;
        walk.field()?;
    }
    require(digests.len() == digest_count, "digest table")?;
    let kinds: Vec<&str> = objects.iter().map(|item| item.kind.as_str()).collect();
    require_canonical_strings(&strings, &kinds, &references)?;
    let expected = if uses_spans {
        canonical_spans(objects, &ordinals)
    } else {
        vec![None; objects.len()]
    };
    require(spans == expected, "source spans")?;
    let used: BTreeSet<usize> = ordinals.into_iter().collect();
    require(used.len() == blob_count, "blob table")
}

pub(crate) fn require_canonical_event_body(
    body: &[u8],
    events: &[KnowledgeEventV1],
) -> Result<(), KnoloError> {
    let mut walk = Walk(VqfReader::new(body));
    walk.0.bytes(2)?;
    let (digest_count, strings) = walk.tables()?;
    walk.number()?;
    let mut digests = BTreeSet::new();
    let mut references = Vec::with_capacity(events.len() * 2);
    for _ in events {
        walk.number()?;
        digests.insert(walk.number()?);
        digests.insert(walk.number()?);
        for _ in 0..walk.number()? {
            digests.insert(walk.number()?);
        }
        references.push(walk.string_is_reference()?);
        walk.number()?;
        references.push(walk.string_is_reference()?);
        digests.insert(walk.number()?);
        digests.insert(walk.number()?);
        walk.field()?;
        walk.field()?;
    }
    require(digests.len() == digest_count, "digest table")?;
    let values: Vec<&str> = events
        .iter()
        .flat_map(|event| [event.actor.as_str(), event.kind.as_str()])
        .collect();
    require_canonical_strings(&strings, &values, &references)
}

fn require(condition: bool, part: &str) -> Result<(), KnoloError> {
    if condition {
        Ok(())
    } else {
        Err(KnoloError::InvalidPack(format!("noncanonical VQF {part}")))
    }
}

/// Steps over a body that the decoder has already accepted.
struct Walk<'a>(VqfReader<'a>);

impl<'a> Walk<'a> {
    fn number(&mut self) -> Result<usize, KnoloError> {
        usize::try_from(self.0.uvarint()?)
            .map_err(|_| KnoloError::InvalidPack("VQF number overflow".into()))
    }

    fn field(&mut self) -> Result<&'a [u8], KnoloError> {
        let length = self.number()?;
        self.0.bytes(length)
    }

    /// The digest count and the string table.
    fn tables(&mut self) -> Result<(usize, Vec<&'a [u8]>), KnoloError> {
        let digest_count = Walk(VqfReader::new(self.field()?)).number()?;
        let mut table = Walk(VqfReader::new(self.field()?));
        let mut strings = Vec::new();
        for _ in 0..table.number()? {
            strings.push(table.field()?);
        }
        Ok((digest_count, strings))
    }

    fn string_is_reference(&mut self) -> Result<bool, KnoloError> {
        let is_reference = self.0.byte()? == 1;
        if is_reference {
            self.number()?;
        } else {
            self.field()?;
        }
        Ok(is_reference)
    }
}

fn number_size(value: usize) -> usize {
    (usize::BITS - value.leading_zeros()).div_ceil(7).max(1) as usize
}

fn field_size(length: usize) -> usize {
    number_size(length) + length
}

fn require_canonical_strings(
    table: &[&[u8]],
    values: &[&str],
    references: &[bool],
) -> Result<(), KnoloError> {
    let mut uses: BTreeMap<&[u8], usize> = BTreeMap::new();
    for value in values {
        *uses.entry(value.as_bytes()).or_default() += 1;
    }
    let mut canonical: Vec<&[u8]> = Vec::new();
    for (value, count) in uses {
        let size = field_size(value.len());
        let ordinal = canonical.len();
        let growth = number_size(ordinal + 1) - number_size(ordinal);
        if count * size > count * number_size(ordinal) + size + growth {
            canonical.push(value);
        }
    }
    require(table == canonical, "string table")?;
    let is_canonical = values.iter().zip(references).all(|(value, reference)| {
        let ordinal = canonical.binary_search(&value.as_bytes());
        *reference == ordinal.is_ok_and(|at| number_size(at) < field_size(value.len()))
    });
    require(is_canonical, "string reference")
}

/// Sizes of blob ordinals while chunks move from blobs to source spans.
struct BlobTable {
    /// Records that name each blob, whole or as a span source.
    references: Vec<usize>,
    count: usize,
    /// The blob whose ordinal is each boundary, or the table length when none is.
    boundaries: [usize; 3],
    /// A kept blob points to itself, a removed one towards the next kept blob.
    next: Vec<usize>,
}

impl BlobTable {
    fn new(blobs: &[usize], count: usize) -> Self {
        let mut references = vec![0; count];
        for blob in blobs {
            references[*blob] += 1;
        }
        Self {
            references,
            count,
            boundaries: ORDINAL_BOUNDARIES.map(|boundary| boundary.min(count)),
            next: (0..=count).collect(),
        }
    }

    fn boundaries_without(&mut self, blob: usize) -> [usize; 3] {
        self.boundaries.map(|boundary| {
            if blob <= boundary && boundary < self.references.len() {
                self.kept(boundary + 1)
            } else {
                boundary
            }
        })
    }

    /// Bytes saved by dropping an entry, including ordinals that shrink.
    fn removal_saving(&self, blob: usize, length: usize) -> usize {
        let shrunk: usize = self
            .boundaries
            .iter()
            .filter(|boundary| blob < **boundary)
            .filter_map(|boundary| self.references.get(*boundary))
            .sum();
        field_size(length) + number_size(self.count) - number_size(self.count - 1) + shrunk
    }

    /// The first blob at or after `blob` that is still in the table.
    fn kept(&mut self, mut blob: usize) -> usize {
        while self.next[blob] != blob {
            self.next[blob] = self.next[self.next[blob]];
            blob = self.next[blob];
        }
        blob
    }
}

fn ordinal_size(blob: usize, boundaries: &[usize; 3]) -> usize {
    1 + boundaries
        .iter()
        .filter(|boundary| blob >= **boundary)
        .count()
}

/// KIP-0027 selection: groups of equal chunks, in record order, that shrink the
/// body. `ordinals` holds the blob each record names in the body under test.
fn canonical_spans(objects: &[KnowledgeObjectV1], ordinals: &[usize]) -> Vec<Option<Span>> {
    let mut table: Vec<&[u8]> = objects.iter().map(|item| item.bytes.as_slice()).collect();
    table.sort_unstable();
    table.dedup();
    let blobs: Vec<usize> = objects
        .iter()
        .map(|item| table.partition_point(|blob| *blob < item.bytes.as_slice()))
        .collect();
    let sources: HashMap<&str, usize> = objects
        .iter()
        .enumerate()
        .filter(|(_, item)| item.kind == "source")
        .map(|(index, item)| (item.id.as_str(), index))
        .collect();

    // (record, source record, offset) for each group of equal chunks.
    let mut groups: Vec<Vec<(usize, usize, usize)>> = Vec::new();
    let mut group_of: HashMap<usize, usize> = HashMap::new();
    for (index, item) in objects.iter().enumerate() {
        let Some(&source) = source_object(item).and_then(|id| sources.get(id)) else {
            continue;
        };
        let Some(offset) = lowest_offset(&objects[source].bytes, &item.bytes) else {
            continue;
        };
        let group = *group_of.entry(blobs[index]).or_insert_with(|| {
            groups.push(Vec::new());
            groups.len() - 1
        });
        groups[group].push((index, source, offset));
    }

    let mut layout = BlobTable::new(&blobs, table.len());
    let mut spans = vec![None; objects.len()];
    for members in groups {
        let first = members[0].0;
        let (blob, length) = (blobs[first], objects[first].bytes.len());
        let is_removed = layout.references[blob] == members.len();
        let (boundaries, removed) = if is_removed {
            (
                layout.boundaries_without(blob),
                layout.removal_saving(blob, length),
            )
        } else {
            (layout.boundaries, 0)
        };
        let saved = removed + members.len() * ordinal_size(blob, &layout.boundaries);
        let spent: usize = members
            .iter()
            .map(|(_, source, offset)| {
                ordinal_size(blobs[*source], &boundaries)
                    + number_size(*offset)
                    + number_size(length)
            })
            .sum();
        if saved <= spent {
            continue;
        }
        if is_removed {
            layout.boundaries = boundaries;
            layout.next[blob] = blob + 1;
            layout.count -= 1;
        }
        layout.references[blob] -= members.len();
        for (index, source, offset) in members {
            layout.references[blobs[source]] += 1;
            spans[index] = Some(Span {
                blob: ordinals[source],
                offset,
            });
        }
    }
    spans
}

fn source_object(item: &KnowledgeObjectV1) -> Option<&str> {
    let CborValue::Map(meta) = &item.meta else {
        return None;
    };
    match meta.iter().find(|(key, _)| key == "sourceObject") {
        Some((_, CborValue::Text(id))) if item.kind == "chunk" => Some(id),
        _ => None,
    }
}

/// Knuth-Morris-Pratt search: linear in the source and the chunk.
fn lowest_offset(source: &[u8], target: &[u8]) -> Option<usize> {
    let mut fallback = vec![0; target.len()];
    let mut matched = 0;
    for index in 1..target.len() {
        while matched > 0 && target[index] != target[matched] {
            matched = fallback[matched - 1];
        }
        matched += usize::from(target[index] == target[matched]);
        fallback[index] = matched;
    }
    if target.is_empty() {
        return Some(0);
    }
    matched = 0;
    for (index, byte) in source.iter().enumerate() {
        while matched > 0 && *byte != target[matched] {
            matched = fallback[matched - 1];
        }
        matched += usize::from(*byte == target[matched]);
        if matched == target.len() {
            return Some(index + 1 - matched);
        }
    }
    None
}
