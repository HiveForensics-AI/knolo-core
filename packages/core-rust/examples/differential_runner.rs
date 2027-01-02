//! Rust side of the differential conformance run. See `conformance/differential/README.md`.
//!
//! Reads `case<TAB>operation<TAB>hex...` lines and writes `case<TAB>outcome<TAB>hex`.

use std::io::{BufRead, Write};
use std::panic::{catch_unwind, AssertUnwindSafe};

use knolo_core_rust::{
    create_kar_dossier_v5, derive_kite_world, evaluate_kar_v5, mount_knowledge_image,
    query_knowledge_image_v5,
};

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn unhex(text: &str) -> Vec<u8> {
    (0..text.len())
        .step_by(2)
        .map(|index| u8::from_str_radix(&text[index..index + 2], 16).expect("hex field"))
        .collect()
}

fn quote(text: &str) -> String {
    let mut out = String::from("\"");
    for ch in text.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{8}' => out.push_str("\\b"),
            '\u{c}' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            ch if (ch as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", ch as u32)),
            ch => out.push(ch),
        }
    }
    out.push('"');
    out
}

fn list(items: &[String]) -> String {
    format!(
        "[{}]",
        items
            .iter()
            .map(|item| quote(item))
            .collect::<Vec<_>>()
            .join(",")
    )
}

fn optional(value: &Option<String>) -> String {
    value.as_deref().map(quote).unwrap_or_else(|| "null".into())
}

fn run(operation: &str, fields: &[Vec<u8>]) -> Result<String, String> {
    let text = |index: usize| std::str::from_utf8(&fields[index]).expect("UTF-8 field");
    match operation {
        "image" => {
            let image = mount_knowledge_image(&fields[0]).map_err(|error| error.to_string())?;
            let mut out = vec![
                image.state_root.clone(),
                image.commit_digest.clone(),
                image.active_superblock.to_string(),
                image.commit.sequence.to_string(),
                image.segments.len().to_string(),
            ];
            for item in &image.objects {
                out.push(format!(
                    "object {} {} {}",
                    item.id,
                    hex(item.kind.as_bytes()),
                    hex(&item.bytes)
                ));
            }
            for item in &image.events {
                out.push(format!("event {} {}", item.id, item.actor_counter));
            }
            Ok(out.join("\n"))
        }
        "query" => {
            let image = mount_knowledge_image(&fields[0]).map_err(|error| error.to_string())?;
            let result =
                query_knowledge_image_v5(&image, text(1)).map_err(|error| error.to_string())?;
            let mut out = vec![result.plan_root, result.result_root];
            out.extend(result.hits.into_iter().map(|hit| hit.object_id));
            Ok(out.join("\n"))
        }
        "kar" => {
            let evaluation = evaluate_kar_v5(&fields[0], text(1), text(2), text(3))
                .map_err(|error| error.code)?;
            let dossier = create_kar_dossier_v5(&fields[0], text(1), text(2), text(3))
                .map_err(|error| error.code)?;
            Ok(format!(
                "{{\"evaluation\":{},\"karRoot\":{},\"manifest\":{},\"markdown\":{}}}",
                evaluation.json,
                quote(&evaluation.kar_root),
                dossier.manifest_json,
                quote(&dossier.markdown)
            ))
        }
        "kite" => {
            let derived = derive_kite_world(text(0))?;
            Ok(format!(
                "[{},{},{},{},{},{},{},{},{},{},{},{},{}]",
                quote(&derived.verdict),
                optional(&derived.base_world),
                derived.agrees,
                derived
                    .witness
                    .as_deref()
                    .map(list)
                    .unwrap_or_else(|| "null".into()),
                derived.worlds_checked,
                derived.variants_checked,
                derived.counterfactual_changes,
                optional(&derived.invariance_root),
                list(&derived.negative_collections),
                list(&derived.obligation_ids),
                list(&derived.source_partitions),
                list(&derived.met),
                list(&derived.unmet)
            ))
        }
        _ => Err(format!("unknown operation {operation}")),
    }
}

fn main() {
    std::panic::set_hook(Box::new(|_| {}));
    let stdin = std::io::stdin();
    let stdout = std::io::stdout();
    let mut out = stdout.lock();
    for line in stdin.lock().lines() {
        let line = line.expect("stdin line");
        let mut parts = line.split('\t');
        let case = parts.next().expect("case");
        let operation = parts.next().expect("operation");
        let fields = parts.map(unhex).collect::<Vec<_>>();
        let (outcome, text) = match catch_unwind(AssertUnwindSafe(|| run(operation, &fields))) {
            Ok(Ok(text)) => ("ok", text),
            Ok(Err(text)) => ("error", text),
            Err(cause) => (
                "crash",
                cause
                    .downcast_ref::<String>()
                    .cloned()
                    .or_else(|| cause.downcast_ref::<&str>().map(|text| text.to_string()))
                    .unwrap_or_default(),
            ),
        };
        writeln!(out, "{case}\t{outcome}\t{}", hex(text.as_bytes())).expect("stdout line");
    }
}
