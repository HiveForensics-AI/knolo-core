//! Minimal 0xPlaygrounds/rig + rmcp stdio client for @knolo/mcp@0.2.7.
//!
//! Launches a pinned Knolo MCP server over stdio, verifies the mounted image,
//! discovers read-only Knolo tools (knolo_search, knolo_get, knolo_verify,
//! knolo_status), and runs one offline search without calling any LLM API.
//! Attach the discovered rmcp tools to your Rig AgentBuilder (rig-core /
//! rig-rmcp) when configuring a model provider in your application.
//!
//! A receipt is an integrity check. It does not mean a claim is proven.

use anyhow::{bail, Context, Result};
use rmcp::model::CallToolRequestParams;
use rmcp::service::ServiceExt;
use rmcp::transport::child_process::TokioChildProcess;
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use std::env;
use std::fs;
use std::path::Path;
use tokio::process::Command;

const DEFAULT_PINNED_PACKAGE: &str = "@knolo/mcp@0.2.7";
const REQUIRED_TOOLS: [&str; 4] = [
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
];

#[derive(Debug, Deserialize)]
struct McpServersFile {
    #[serde(rename = "mcpServers")]
    mcp_servers: BTreeMap<String, McpServerEntry>,
}

#[derive(Debug, Deserialize)]
struct McpServerEntry {
    command: String,
    args: Vec<String>,
}

fn load_knolo_launcher(mcp_json_path: &Path) -> Result<(String, Vec<String>)> {
    let config_override = env::var("KNOLO_MCP_CONFIG")
        .context("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path")?;
    let trimmed_config = config_override.trim();
    if trimmed_config.is_empty() || !Path::new(trimmed_config).is_absolute() {
        bail!("KNOLO_MCP_CONFIG must be an absolute path; refusing to start");
    }

    if let Ok(custom_cmd) = env::var("KNOLO_MCP_COMMAND") {
        let mut custom_args: Vec<String> = match env::var("KNOLO_MCP_ARGS") {
            Ok(raw) if !raw.trim().is_empty() => {
                serde_json::from_str(&raw).context("KNOLO_MCP_ARGS must be a JSON string array")?
            }
            _ => Vec::new(),
        };
        custom_args.push("--config".to_string());
        custom_args.push(trimmed_config.to_string());
        return Ok((custom_cmd, custom_args));
    }

    let raw = fs::read_to_string(mcp_json_path)
        .with_context(|| format!("Failed to read {}", mcp_json_path.display()))?;
    let parsed: McpServersFile =
        serde_json::from_str(&raw).context("Invalid examples/rig/mcp.json")?;
    let entry = parsed
        .mcp_servers
        .get("knolo")
        .context("mcp.json must define mcpServers.knolo")?;

    if !entry.args.iter().any(|arg| arg == DEFAULT_PINNED_PACKAGE) {
        bail!("mcp.json must pin {}", DEFAULT_PINNED_PACKAGE);
    }

    let mut args = entry.args.clone();
    let config_pos = args
        .iter()
        .position(|arg| arg == "--config")
        .context("mcp.json args must include --config")?;
    if config_pos + 1 >= args.len() {
        bail!("mcp.json --config flag must be followed by a path");
    }
    args[config_pos + 1] = trimmed_config.to_string();

    Ok((entry.command.clone(), args))
}

#[tokio::main]
async fn main() -> Result<()> {
    let mcp_json_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("mcp.json");
    let (command, args) = load_knolo_launcher(&mcp_json_path)?;

    let mut child = Command::new(&command);
    child.args(&args);

    let transport = TokioChildProcess::new(child)
        .context("Failed to launch Knolo MCP stdio child process")?;
    let client = ().serve(transport).await.context("MCP handshake failed")?;

    let tools = client
        .list_all_tools()
        .await
        .context("Failed to list Knolo MCP tools")?;
    let mut tool_names: Vec<String> = tools.iter().map(|t| t.name.to_string()).collect();
    tool_names.sort();

    for required in REQUIRED_TOOLS {
        if !tool_names.iter().any(|name| name == required) {
            bail!("Missing required Knolo MCP tool: {}", required);
        }
    }

    let verify_result = client
        .call_tool(CallToolRequestParams::new("knolo_verify"))
        .await
        .context("knolo_verify call failed")?;

    let mut search_args: Map<String, Value> = Map::new();
    search_args.insert("query".to_string(), json!("enterprise refunds"));
    search_args.insert("limit".to_string(), json!(3));

    let search_result = client
        .call_tool(CallToolRequestParams::new("knolo_search").with_arguments(search_args))
        .await
        .context("knolo_search call failed")?;

    println!(
        "{}",
        serde_json::to_string_pretty(&json!({
            "host": "rig",
            "modelCalled": false,
            "tools": tool_names,
            "verify": verify_result,
            "search": search_result,
            "note": "A receipt is an integrity check. It does not mean a claim is proven."
        }))?
    );

    client.cancel().await?;
    Ok(())
}
