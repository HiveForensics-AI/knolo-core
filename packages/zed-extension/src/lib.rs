use schemars::JsonSchema;
use serde::Deserialize;
use zed::settings::ContextServerSettings;
use zed_extension_api::{
    self as zed, serde_json, Command, ContextServerConfiguration, ContextServerId, Project, Result,
};

const PACKAGE: &str = "@knolo/mcp@0.2.5";

#[derive(Debug, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct KnoloSettings {
    config_path: String,
}

struct KnoloExtension;

fn is_absolute_config_path(path: &str, windows: bool) -> bool {
    if windows {
        if path.ends_with('\\') || path.ends_with('/') {
            return false;
        }
        let bytes = path.as_bytes();
        let drive_anchored = bytes.len() > 3
            && bytes[0].is_ascii_alphabetic()
            && bytes[1] == b':'
            && (bytes[2] == b'\\' || bytes[2] == b'/');
        let unc = if let Some(rest) = path.strip_prefix("\\\\") {
            let mut parts = rest.split(['\\', '/']);
            matches!(
                (parts.next(), parts.next(), parts.next()),
                (Some(host), Some(share), Some(leaf))
                    if !host.is_empty()
                        && host != "."
                        && host != "?"
                        && !share.is_empty()
                        && !leaf.is_empty()
            )
        } else {
            false
        };
        drive_anchored || unc
    } else {
        path.starts_with('/') && path.len() > 1 && !path.ends_with('/')
    }
}

fn parse_config_path(value: serde_json::Value, windows: bool) -> Result<String> {
    let parsed: KnoloSettings =
        serde_json::from_value(value).map_err(|_| "invalid config_path settings".to_string())?;
    if parsed.config_path.chars().any(char::is_control) {
        return Err("config_path must not contain control characters".into());
    }
    let config_path = parsed.config_path.trim();
    if config_path.is_empty() {
        return Err("missing config_path".into());
    }
    if !is_absolute_config_path(config_path, windows) {
        return Err("config_path must be an absolute path".into());
    }
    Ok(config_path.to_string())
}

impl KnoloExtension {
    fn config_path(project: &Project) -> Result<String> {
        let settings = ContextServerSettings::for_project("knolo", project)?;
        let Some(value) = settings.settings else {
            return Err("missing config_path".into());
        };
        let (os, _architecture) = zed::current_platform();
        let windows = matches!(os, zed::Os::Windows);
        parse_config_path(value, windows)
    }
}

fn npx_command_from_node(node: &str, windows: bool) -> Result<String> {
    if node.is_empty() || node.trim() != node || node.chars().any(char::is_control) {
        return Err("invalid node binary path".into());
    }
    let npx_name = if windows { "npx.cmd" } else { "npx" };
    let index = if windows {
        node.rfind(['\\', '/'])
    } else {
        node.rfind('/')
    };
    let Some(index) = index else {
        return Err("node binary has no directory".into());
    };
    let file_name = &node[index + 1..];
    if file_name.is_empty() || file_name == "." || file_name == ".." {
        return Err("node binary path must end with a file name".into());
    }
    let separator = if windows && node.as_bytes().get(index) == Some(&b'\\') {
        '\\'
    } else {
        '/'
    };
    Ok(format!("{}{}{}", &node[..index], separator, npx_name))
}

fn npx_command() -> Result<String> {
    let node = zed::node_binary_path()?;
    let (os, _architecture) = zed::current_platform();
    let windows = matches!(os, zed::Os::Windows);
    npx_command_from_node(&node, windows)
}

impl zed::Extension for KnoloExtension {
    fn new() -> Self {
        Self
    }

    fn context_server_command(
        &mut self,
        _context_server_id: &ContextServerId,
        project: &Project,
    ) -> Result<Command> {
        let config_path = Self::config_path(project)?;
        Ok(Command {
            command: npx_command()?,
            args: vec!["-y".into(), PACKAGE.into(), "--config".into(), config_path],
            env: vec![],
        })
    }

    fn context_server_configuration(
        &mut self,
        _context_server_id: &ContextServerId,
        _project: &Project,
    ) -> Result<Option<ContextServerConfiguration>> {
        let installation_instructions =
            include_str!("../configuration/installation_instructions.md").to_string();
        let default_settings = include_str!("../configuration/default_settings.jsonc").to_string();
        let settings_schema = serde_json::to_string(&schemars::schema_for!(KnoloSettings))
            .map_err(|error| error.to_string())?;
        Ok(Some(ContextServerConfiguration {
            installation_instructions,
            default_settings,
            settings_schema,
        }))
    }
}

zed::register_extension!(KnoloExtension);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_config_path_rejects_unknown_fields_relative_paths_and_control_chars() {
        assert!(parse_config_path(
            serde_json::json!({
                "config_path": "/abs/knolo-mcp.json",
                "unknown": true
            }),
            false
        )
        .is_err());

        for bad in [
            "",
            "   ",
            "/",
            "/etc/knolo/",
            "knolo-mcp.json",
            "./knolo-mcp.json",
            "../knolo-mcp.json",
            "--help",
            "/abs/knolo\0.json",
            "/abs/knolo\n.json",
            "\n/abs/knolo.json",
            "/abs/knolo.json\r\n",
            "\t/abs/knolo.json",
        ] {
            assert!(
                parse_config_path(serde_json::json!({ "config_path": bad }), false).is_err(),
                "POSIX should reject {bad:?}"
            );
        }

        for bad_win in [
            "knolo-mcp.json",
            "C:knolo-mcp.json",
            "C:\\",
            "C:\\knolo\\",
            "\\\\",
            "\\\\server",
            "\\\\server\\",
            "\\\\server\\share",
            "\\\\server\\share\\",
            "C:\\knolo\0.json",
            "\nC:\\knolo\\knolo-mcp.json",
        ] {
            assert!(
                parse_config_path(serde_json::json!({ "config_path": bad_win }), true).is_err(),
                "Windows should reject {bad_win:?}"
            );
        }
    }

    #[test]
    fn parse_config_path_accepts_valid_absolute_paths() {
        assert_eq!(
            parse_config_path(
                serde_json::json!({ "config_path": "  /etc/knolo/knolo-mcp.json  " }),
                false
            )
            .unwrap(),
            "/etc/knolo/knolo-mcp.json"
        );
        assert_eq!(
            parse_config_path(
                serde_json::json!({ "config_path": "C:\\knolo\\knolo-mcp.json" }),
                true
            )
            .unwrap(),
            "C:\\knolo\\knolo-mcp.json"
        );
        assert_eq!(
            parse_config_path(
                serde_json::json!({ "config_path": "\\\\server\\share\\knolo-mcp.json" }),
                true
            )
            .unwrap(),
            "\\\\server\\share\\knolo-mcp.json"
        );
    }

    #[test]
    fn npx_command_from_node_rejects_trailing_separators_and_control_chars() {
        assert!(npx_command_from_node("", false).is_err());
        assert!(npx_command_from_node("node", false).is_err());
        assert!(npx_command_from_node("/usr/local/bin/", false).is_err());
        assert!(npx_command_from_node("/usr/local/bin/node\0", false).is_err());
        assert!(npx_command_from_node("C:\\nodejs\\", true).is_err());
        assert!(npx_command_from_node("/usr/local/bin/.", false).is_err());
        assert!(npx_command_from_node("/usr/local/bin/..", false).is_err());
        assert!(npx_command_from_node(" /usr/local/bin/node ", false).is_err());

        assert_eq!(
            npx_command_from_node("/usr/local/bin/node", false).unwrap(),
            "/usr/local/bin/npx"
        );
        assert_eq!(
            npx_command_from_node("C:\\nodejs\\node.exe", true).unwrap(),
            "C:\\nodejs\\npx.cmd"
        );
    }
}
