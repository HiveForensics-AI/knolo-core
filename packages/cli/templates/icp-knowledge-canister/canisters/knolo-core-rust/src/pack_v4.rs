//! The V4 pack container: a header, the source manifest, a directory, then the
//! sections the directory describes.
//!
//! The checks are those of `parsePackV4` in the TypeScript runtime, so a pack
//! that one runtime refuses does not mount or migrate in the other.

use std::collections::{HashMap, HashSet};

use crate::pack_json::PackJson;
use crate::{claim_graph, digest_from_raw, parse_meta, sha256, KnoloError, Pack, ParsedBlocks};

const MAGIC: &[u8] = b"KNLOV4\0\0";
const FIXED_HEADER: usize = 192;
const MANIFEST_DIGEST: std::ops::Range<usize> = 32..112;
const PACK_DIGEST: std::ops::Range<usize> = 112..192;
/// The header repeats the manifest section, so both have the same limit.
const MAX_SECTION: u64 = 512 * 1024 * 1024;
const MAX_SECTIONS: u32 = 1024;
const REQUIRED: [&str; 5] = ["metadata", "lexicon", "postings", "chunks", "manifest"];
const OPTIONAL: [&str; 2] = ["semantic", "claims"];

pub(crate) fn is_v4_pack(bytes: &[u8]) -> bool {
    bytes.starts_with(MAGIC)
}

pub(crate) fn parse_v4_pack(bytes: &[u8]) -> Result<Pack, KnoloError> {
    let container = Container::read(bytes)?;

    let metadata_json = container.text("metadata")?;
    let metadata = PackJson::parse(metadata_json)?;
    if metadata.get("version").and_then(PackJson::as_number) != Some(4.0) {
        return Err(invalid("the metadata section is not version 4"));
    }
    let meta = parse_meta(&metadata)?;

    let lexicon = read_lexicon(&container.json("lexicon")?)
        .ok_or_else(|| invalid("bad lexicon section"))?;
    let postings = container.section("postings")?;
    if postings.len() % 4 != 0 {
        return Err(invalid("bad postings length"));
    }
    let postings = postings
        .chunks_exact(4)
        .map(|item| u32::from_le_bytes(item.try_into().unwrap()))
        .collect();
    let chunks = read_chunks(&container.json("chunks")?)
        .ok_or_else(|| invalid("bad chunks section"))?;
    if chunks.texts.len() != meta.stats.blocks {
        return Err(invalid("the chunk count differs from the metadata"));
    }

    if container.find("semantic").is_some()
        && !is_semantic(&container.json("semantic")?, chunks.texts.len())
    {
        return Err(invalid("bad semantic section"));
    }
    let claims_json = match container.find("claims") {
        // Migration keeps these bytes as they are.
        Some(claims) if claim_graph::is_claim_graph(&container.json("claims")?) => {
            Some(String::from_utf8_lossy(claims).into_owned())
        }
        Some(_) => return Err(invalid("bad claims section")),
        None => None,
    };

    Ok(Pack {
        meta,
        lexicon,
        postings,
        blocks: chunks.texts,
        headings: chunks.headings,
        doc_ids: chunks.doc_ids,
        namespaces: chunks.namespaces,
        block_token_lens: chunks.lens,
        metadata_json: metadata_json.to_string(),
        claims_json,
    })
}

struct Container<'a> {
    sections: Vec<(Vec<u16>, &'a [u8])>,
}

impl<'a> Container<'a> {
    /// Checks every length and digest, and finds the sections.
    fn read(bytes: &'a [u8]) -> Result<Self, KnoloError> {
        if bytes.len() < FIXED_HEADER {
            return Err(invalid("truncated header"));
        }
        let word = |at: usize| u32::from_le_bytes(bytes[at..at + 4].try_into().unwrap());
        if u16::from_le_bytes([bytes[8], bytes[9]]) != 4 {
            return Err(invalid("unsupported format version"));
        }
        let (header_length, section_count) = (u64::from(word(12)), word(16));
        let (manifest_length, directory_length) = (u64::from(word(20)), u64::from(word(24)));
        if header_length != FIXED_HEADER as u64 + manifest_length + directory_length
            || header_length > MAX_SECTION
            || header_length > bytes.len() as u64
            || !(1..=MAX_SECTIONS).contains(&section_count)
        {
            return Err(invalid("bad header"));
        }
        let header_length = header_length as usize;
        let (manifest, directory) =
            bytes[FIXED_HEADER..header_length].split_at(manifest_length as usize);
        if stored_digest(&bytes[MANIFEST_DIGEST]) != Some(digest(manifest)) {
            return Err(invalid("manifest digest mismatch"));
        }
        let manifest_json = PackJson::parse(decode(manifest)?)?;
        let directory = PackJson::parse(decode(directory)?)?;
        let entries = directory.as_array().unwrap_or_default();
        if manifest_json.get("version").and_then(PackJson::as_number) != Some(4.0)
            || manifest_json.get("sources").and_then(PackJson::as_array).is_none()
            || entries.len() != section_count as usize
        {
            return Err(invalid("bad manifest or directory"));
        }

        let mut container = Container { sections: Vec::with_capacity(entries.len()) };
        let mut ranges = Vec::with_capacity(entries.len());
        for entry in entries {
            let (name, range) = section_range(entry, header_length, bytes.len())
                .filter(|(name, _)| container.sections.iter().all(|(other, _)| other != name))
                .ok_or_else(|| invalid("bad directory entry"))?;
            let label = String::from_utf16_lossy(&name);
            let known = REQUIRED.iter().chain(&OPTIONAL).any(|known| *known == label);
            if !known && entry.get("required") == Some(&PackJson::Bool(true)) {
                return Err(invalid(&format!("unknown required section: {label}")));
            }
            let section = &bytes[range.clone()];
            if entry.get("digest").and_then(PackJson::as_string) != Some(digest(section)) {
                return Err(invalid(&format!("section digest mismatch: {label}")));
            }
            container.sections.push((name, section));
            ranges.push(range);
        }
        ranges.sort_by_key(|range| range.start);
        if ranges.windows(2).any(|pair| pair[1].start < pair[0].end) {
            return Err(invalid("overlapping sections"));
        }
        let end = ranges.iter().map(|range| range.end).max().unwrap_or(header_length);
        if stored_digest(&bytes[PACK_DIGEST]) != Some(digest(&bytes[header_length..end])) {
            return Err(invalid("pack digest mismatch"));
        }
        for name in REQUIRED {
            container.section(name)?;
        }
        if container.section("manifest")? != manifest {
            return Err(invalid("the manifest section differs from the header"));
        }
        Ok(container)
    }

    fn find(&self, name: &str) -> Option<&'a [u8]> {
        self.sections
            .iter()
            .find(|(units, _)| units.iter().copied().eq(name.encode_utf16()))
            .map(|(_, section)| *section)
    }

    fn section(&self, name: &str) -> Result<&'a [u8], KnoloError> {
        self.find(name).ok_or_else(|| invalid(&format!("missing section: {name}")))
    }

    fn text(&self, name: &str) -> Result<&'a str, KnoloError> {
        decode(self.section(name)?)
    }

    fn json(&self, name: &str) -> Result<PackJson, KnoloError> {
        PackJson::parse(self.text(name)?)
    }
}

/// The name and place of a section, if its entry is complete and in bounds.
fn section_range(
    entry: &PackJson,
    header_length: usize,
    file_length: usize,
) -> Option<(Vec<u16>, std::ops::Range<usize>)> {
    let name = match entry.get("name")? {
        PackJson::String(name) if !name.is_empty() => name.clone(),
        _ => return None,
    };
    if !matches!(entry.get("required")?, PackJson::Bool(_)) {
        return None;
    }
    let start = integer(entry.get("offset")?)?;
    let length = integer(entry.get("length")?).filter(|length| *length <= MAX_SECTION)?;
    let end = start + length;
    (start >= header_length as u64 && end <= file_length as u64)
        .then_some((name, start as usize..end as usize))
}

/// Terms must be unique, and so must their ids.
fn read_lexicon(value: &PackJson) -> Option<HashMap<String, u32>> {
    let entries = value.as_array()?;
    let mut lexicon = HashMap::with_capacity(entries.len());
    let mut terms = HashSet::with_capacity(entries.len());
    let mut ids = HashSet::with_capacity(entries.len());
    for entry in entries {
        let [PackJson::String(term), id] = entry.as_array()? else {
            return None;
        };
        let id = integer(id).filter(|id| *id > 0)?;
        if !terms.insert(term) || !ids.insert(id) {
            return None;
        }
        // No query token is an unpaired surrogate and no posting is wider than
        // `u32`, so an entry that does not fit these types never matches.
        if let (Ok(term), Ok(id)) = (String::from_utf16(term), u32::try_from(id)) {
            lexicon.insert(term, id);
        }
    }
    Some(lexicon)
}

fn read_chunks(value: &PackJson) -> Option<ParsedBlocks> {
    let chunks = value.as_array()?;
    let mut blocks = ParsedBlocks {
        texts: Vec::with_capacity(chunks.len()),
        headings: Vec::with_capacity(chunks.len()),
        doc_ids: Vec::with_capacity(chunks.len()),
        namespaces: Vec::with_capacity(chunks.len()),
        lens: Vec::with_capacity(chunks.len()),
    };
    for chunk in chunks {
        let PackJson::String(text) = chunk.get("text")? else {
            return None;
        };
        // An unpaired surrogate becomes U+FFFD, as in `TextEncoder`.
        blocks.texts.push(String::from_utf16_lossy(text));
        blocks.headings.push(optional_string(chunk.get("heading"))?);
        blocks.doc_ids.push(optional_string(chunk.get("docId"))?);
        blocks.namespaces.push(optional_string(chunk.get("namespace"))?);
        blocks.lens.push(match chunk.get("len") {
            Some(PackJson::Number(length)) if length.is_sign_negative() => return None,
            Some(length) => usize::try_from(integer(length)?).ok()?,
            None => 0,
        });
    }
    Some(blocks)
}

/// `None` if the value is neither absent, `null` nor a string Rust can hold.
fn optional_string(value: Option<&PackJson>) -> Option<Option<String>> {
    match value {
        None | Some(PackJson::Null) => Some(None),
        Some(value) => value.as_string().map(Some),
    }
}

/// Whether the section holds one vector for each block.
fn is_semantic(value: &PackJson, blocks: usize) -> bool {
    let integers = |key: &str, range: std::ops::RangeInclusive<f64>| {
        let items = value.get(key)?.as_array()?;
        items
            .iter()
            .all(|item| {
                item.as_number()
                    .is_some_and(|item| item.fract() == 0.0 && range.contains(&item))
            })
            .then_some(items.len() as u64)
    };
    let Some(dimensions) = value.get("dims").and_then(integer).filter(|dims| *dims > 0) else {
        return false;
    };
    let blocks = blocks as u64;
    value.get("encoding").and_then(PackJson::as_string).as_deref() == Some("int8_l2norm")
        && matches!(value.get("modelId"), None | Some(PackJson::String(_)))
        && matches!(value.get("perVectorScale"), None | Some(PackJson::Bool(_)))
        && integers("vecs", -128.0..=127.0) == blocks.checked_mul(dimensions)
        && (value.get("scales").is_none() || integers("scales", 0.0..=65535.0) == Some(blocks))
}

/// The value if it is a whole number that JavaScript counts exactly.
fn integer(value: &PackJson) -> Option<u64> {
    const MAX_SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;
    let value = value.as_number()?;
    (value.fract() == 0.0 && (0.0..=MAX_SAFE_INTEGER).contains(&value)).then_some(value as u64)
}

fn digest(bytes: &[u8]) -> String {
    digest_from_raw(&sha256(bytes))
}

/// A header digest without its padding.
fn stored_digest(field: &[u8]) -> Option<String> {
    Some(decode(field).ok()?.trim_end_matches('\0').to_string())
}

/// UTF-8 without a leading byte order mark, as `TextDecoder` reads it.
fn decode(bytes: &[u8]) -> Result<&str, KnoloError> {
    let text = std::str::from_utf8(bytes).map_err(|_| invalid("not UTF-8"))?;
    Ok(text.strip_prefix('\u{feff}').unwrap_or(text))
}

fn invalid(reason: &str) -> KnoloError {
    KnoloError::InvalidPack(format!("V4 pack: {reason}"))
}
