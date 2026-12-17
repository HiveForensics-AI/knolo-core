use std::env;
use std::error::Error;
use std::fs;
use std::path::{Path, PathBuf};
use std::process;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rmcp::model::CallToolRequestParams;
use rmcp::transport::{ConfigureCommandExt, TokioChildProcess};
use rmcp::ServiceExt;
use serde_json::{json, Map, Value};
use tokio::process::Command;

const EXPECTED_TOOLS: [&str; 4] = [
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
];

struct TempDirGuard(PathBuf);

impl TempDirGuard {
    fn create(prefix: &str) -> Result<Self, Box<dyn Error>> {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH)?.as_nanos();
        let path = env::temp_dir().join(format!("{prefix}-{}-{nanos}", process::id()));
        fs::create_dir_all(&path)?;
        Ok(Self(path))
    }

    fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TempDirGuard {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn mcp_config_path() -> Result<PathBuf, Box<dyn Error>> {
    let raw = env::var("KNOLO_MCP_CONFIG")
        .map_err(|_| "Set KNOLO_MCP_CONFIG to a knolo-mcp.json file.")?;
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Set KNOLO_MCP_CONFIG to a knolo-mcp.json file.".into());
    }
    Ok(PathBuf::from(trimmed))
}

fn server_command_and_args(config_path: &Path) -> Result<(String, Vec<String>), Box<dyn Error>> {
    let command = env::var("KNOLO_MCP_COMMAND")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "npx".to_string());

    let mut args = match env::var("KNOLO_MCP_ARGS") {
        Ok(raw) if !raw.trim().is_empty() => serde_json::from_str::<Vec<String>>(&raw)
            .map_err(|e| format!("KNOLO_MCP_ARGS must be a JSON string array: {e}"))?,
        _ => vec!["-y".to_string(), "@knolo/mcp@0.2.5".to_string()],
    };

    args.push("--config".to_string());
    args.push(config_path.to_string_lossy().into_owned());
    Ok((command, args))
}

fn extract_text(result: &rmcp::model::CallToolResult) -> String {
    result
        .content
        .iter()
        .filter_map(|item| item.as_text().map(|t| t.text.as_str()))
        .collect::<Vec<_>>()
        .join("\n")
}

fn parse_tool_json(
    result: &rmcp::model::CallToolResult,
    tool_name: &str,
) -> Result<Value, Box<dyn Error>> {
    let text = extract_text(result);
    if result.is_error.unwrap_or(false) {
        return Err(format!("{tool_name} returned error: {text}").into());
    }
    serde_json::from_str(&text)
        .map_err(|e| format!("{tool_name} returned non-JSON payload ({e}): {text}").into())
}

fn json_object(value: Value) -> Result<Map<String, Value>, Box<dyn Error>> {
    value
        .as_object()
        .cloned()
        .ok_or_else(|| "expected JSON object".into())
}

async fn connect_client(
    config_path: &Path,
) -> Result<rmcp::service::RunningService<rmcp::RoleClient, ()>, Box<dyn Error>> {
    let (command, args) = server_command_and_args(config_path)?;
    let transport = TokioChildProcess::new(Command::new(command).configure(|cmd| {
        cmd.args(&args);
    }))?;
    let service = ().serve(transport).await?;
    Ok(service)
}

async fn assert_audit_unavailable(config_path: &Path) -> Result<(), Box<dyn Error>> {
    let work_dir = TempDirGuard::create("knolo-rmcp-audit")?;
    let mut cfg: Map<String, Value> = serde_json::from_str(&fs::read_to_string(config_path)?)?;

    let blocker = work_dir.path().join("not-a-directory");
    fs::write(&blocker, b"blocked")?;
    cfg.insert(
        "auditDir".to_string(),
        Value::String(blocker.join("audit").to_string_lossy().into_owned()),
    );

    let blocked_config = work_dir.path().join("knolo-mcp-blocked.json");
    fs::write(&blocked_config, serde_json::to_vec(&cfg)?)?;

    let service = connect_client(&blocked_config).await?;
    let call_outcome = service
        .call_tool(CallToolRequestParams::new("knolo_search").with_arguments(
            json_object(json!({ "query": "refunds", "limit": 1 }))?,
        ))
        .await;
    let _ = service.cancel().await;

    let combined = match call_outcome {
        Ok(res) => extract_text(&res),
        Err(err) => err.to_string(),
    };
    if !combined.contains("AUDIT_UNAVAILABLE") {
        return Err(format!("expected AUDIT_UNAVAILABLE, got: {combined:?}").into());
    }
    Ok(())
}

async fn run() -> Result<(), Box<dyn Error>> {
    let config_path = mcp_config_path()?;
    let service = connect_client(&config_path).await?;

    let listed = service.list_tools(Default::default()).await?;
    let mut names: Vec<String> = listed
        .tools
        .into_iter()
        .map(|tool| tool.name.into_owned())
        .collect();
    names.sort();
    let expected: Vec<String> = EXPECTED_TOOLS.iter().map(|s| (*s).to_string()).collect();
    if names != expected {
        let _ = service.cancel().await;
        return Err(format!("unexpected tools: {names:?}").into());
    }

    let search_res = service
        .call_tool(CallToolRequestParams::new("knolo_search").with_arguments(
            json_object(json!({ "query": "enterprise refunds", "limit": 4 }))?,
        ))
        .await?;
    let search_data = parse_tool_json(&search_res, "knolo_search")?;
    let hits = search_data["hits"]
        .as_array()
        .ok_or("missing hits array in knolo_search response")?;
    if hits.len() != 1 {
        let _ = service.cancel().await;
        return Err(format!("unexpected hits: {hits:?}").into());
    }
    let hit = &hits[0];
    let excerpt = hit["excerpt"].as_str().unwrap_or("");
    if !excerpt.contains("Annual enterprise refunds") {
        let _ = service.cancel().await;
        return Err(format!("unexpected excerpt: {excerpt:?}").into());
    }
    let image_id = hit["imageId"].as_str().unwrap_or("");
    let state_root = hit["stateRoot"].as_str().unwrap_or("");
    let object_id = hit["objectId"].as_str().unwrap_or("");
    if image_id.is_empty() || state_root.is_empty() || object_id.is_empty() {
        let _ = service.cancel().await;
        return Err(format!("missing hit identity fields: {hit:?}").into());
    }

    let receipt_id = search_data["receipts"]
        .as_array()
        .and_then(|arr| arr.first())
        .and_then(|r| r["receiptId"].as_str())
        .filter(|s| !s.is_empty())
        .ok_or("missing receiptId in knolo_search response")?;

    let cfg: Value = serde_json::from_str(&fs::read_to_string(&config_path)?)?;
    let audit_dir = cfg["auditDir"]
        .as_str()
        .ok_or("missing auditDir in knolo-mcp config")?;
    let receipt_path = Path::new(audit_dir).join(format!("{receipt_id}.json"));
    let receipt: Value = serde_json::from_str(&fs::read_to_string(&receipt_path)?)?;
    if receipt["version"].as_str() != Some("openclaw-knolo-query-v1") {
        let _ = service.cancel().await;
        return Err(format!("unexpected receipt version: {:?}", receipt["version"]).into());
    }

    let get_res = service
        .call_tool(CallToolRequestParams::new("knolo_get").with_arguments(
            json_object(json!({
                "imageId": image_id,
                "stateRoot": state_root,
                "objectId": object_id
            }))?,
        ))
        .await?;
    let get_data = parse_tool_json(&get_res, "knolo_get")?;
    let content = get_data["content"].as_str().unwrap_or("");
    if !content.contains("Annual enterprise refunds") {
        let _ = service.cancel().await;
        return Err(format!("unexpected knolo_get content: {content:?}").into());
    }

    let verify_res = service
        .call_tool(CallToolRequestParams::new("knolo_verify").with_arguments(
            json_object(json!({ "imageId": image_id }))?,
        ))
        .await?;
    let verify_data = parse_tool_json(&verify_res, "knolo_verify")?;
    let results = verify_data["results"]
        .as_array()
        .ok_or("missing results in knolo_verify response")?;
    if results.len() != 1
        || results[0]["imageId"].as_str() != Some(image_id)
        || results[0]["stateRoot"].as_str() != Some(state_root)
        || results[0]["valid"].as_bool() != Some(true)
    {
        let _ = service.cancel().await;
        return Err(format!("knolo_verify failed: {verify_data:?}").into());
    }

    service.cancel().await?;
    assert_audit_unavailable(&config_path).await?;

    let summary = json!({
        "tools": names,
        "objectId": object_id,
        "excerpt": excerpt,
        "receiptId": receipt_id,
        "verified": true,
        "auditFailureChecked": true,
        "modelCalled": false
    });
    println!("{summary}");
    Ok(())
}

#[tokio::main]
async fn main() {
    let outcome = tokio::time::timeout(Duration::from_secs(30), run()).await;
    match outcome {
        Ok(Ok(())) => {}
        Ok(Err(err)) => {
            eprintln!("{err}");
            process::exit(1);
        }
        Err(_) => {
            eprintln!("knolo-rmcp-smoke timed out after 30s");
            process::exit(1);
        }
    }
}
