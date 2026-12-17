// Validate Knolo MCP tools through the official Go MCP SDK
// (github.com/modelcontextprotocol/go-sdk) over stdio.
//
// Offline by default: no API key and no model call.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const publishedPackage = "@knolo/mcp@0.2.5"

var expectedTools = []string{
	"knolo_get",
	"knolo_search",
	"knolo_status",
	"knolo_verify",
}

func mcpConfigPath() (string, error) {
	raw := strings.TrimSpace(os.Getenv("KNOLO_MCP_CONFIG"))
	if raw == "" {
		return "", errors.New("set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path")
	}
	if !filepath.IsAbs(raw) {
		return "", errors.New("KNOLO_MCP_CONFIG must be an absolute path")
	}
	return raw, nil
}

func serverCommand(configPath string) (*exec.Cmd, error) {
	command := strings.TrimSpace(os.Getenv("KNOLO_MCP_COMMAND"))
	if command == "" {
		command = "npx"
	}
	var args []string
	if rawArgs, ok := os.LookupEnv("KNOLO_MCP_ARGS"); ok {
		if err := json.Unmarshal([]byte(rawArgs), &args); err != nil {
			return nil, fmt.Errorf("KNOLO_MCP_ARGS must be a JSON array of strings: %w", err)
		}
	} else {
		args = []string{"-y", publishedPackage}
	}
	args = append(args, "--config", configPath)
	return exec.Command(command, args...), nil
}

func parseToolJSON(res *mcp.CallToolResult, label string) (map[string]any, error) {
	if res == nil {
		return nil, fmt.Errorf("%s returned nil result", label)
	}
	if res.IsError {
		return nil, fmt.Errorf("%s returned tool error: %s", label, extractText(res))
	}
	if m, ok := res.StructuredContent.(map[string]any); ok {
		return m, nil
	}
	for _, block := range res.Content {
		if tc, ok := block.(*mcp.TextContent); ok {
			var parsed map[string]any
			if err := json.Unmarshal([]byte(tc.Text), &parsed); err == nil && parsed != nil {
				return parsed, nil
			}
		}
	}
	return nil, fmt.Errorf("%s returned unexpected payload: %s", label, extractText(res))
}

func extractText(res *mcp.CallToolResult) string {
	if res == nil {
		return ""
	}
	var parts []string
	for _, block := range res.Content {
		if tc, ok := block.(*mcp.TextContent); ok {
			parts = append(parts, tc.Text)
		}
	}
	if len(parts) > 0 {
		return strings.Join(parts, "\n")
	}
	raw, _ := json.Marshal(res.StructuredContent)
	return string(raw)
}

func assertAuditUnavailable(ctx context.Context, configPath string) error {
	workDir, err := os.MkdirTemp("", "knolo-go-mcp-audit-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(workDir)

	raw, err := os.ReadFile(configPath)
	if err != nil {
		return err
	}
	var cfg map[string]any
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return err
	}
	blocker := filepath.Join(workDir, "not-a-directory")
	if err := os.WriteFile(blocker, []byte("blocked"), 0o600); err != nil {
		return err
	}
	cfg["auditDir"] = filepath.Join(blocker, "audit")
	blockedBytes, err := json.Marshal(cfg)
	if err != nil {
		return err
	}
	blockedConfig := filepath.Join(workDir, "knolo-mcp-blocked.json")
	if err := os.WriteFile(blockedConfig, blockedBytes, 0o600); err != nil {
		return err
	}

	cmd, err := serverCommand(blockedConfig)
	if err != nil {
		return err
	}
	client := mcp.NewClient(&mcp.Implementation{Name: "knolo-go-mcp-audit", Version: "1.0.0"}, nil)
	session, err := client.Connect(ctx, &mcp.CommandTransport{Command: cmd}, nil)
	if err != nil {
		return fmt.Errorf("connect blocked audit server: %w", err)
	}
	defer session.Close()

	res, callErr := session.CallTool(ctx, &mcp.CallToolParams{
		Name:      "knolo_search",
		Arguments: map[string]any{"query": "refunds", "limit": 1},
	})
	var combined string
	if callErr != nil {
		combined = callErr.Error()
	} else if res != nil {
		combined = extractText(res)
	}
	if !strings.Contains(combined, "AUDIT_UNAVAILABLE") {
		return fmt.Errorf("expected AUDIT_UNAVAILABLE, got: %q", combined)
	}
	return nil
}

func run() error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	configPath, err := mcpConfigPath()
	if err != nil {
		return err
	}
	cmd, err := serverCommand(configPath)
	if err != nil {
		return err
	}

	client := mcp.NewClient(&mcp.Implementation{Name: "knolo-go-mcp-smoke", Version: "1.0.0"}, nil)
	session, err := client.Connect(ctx, &mcp.CommandTransport{Command: cmd}, nil)
	if err != nil {
		return fmt.Errorf("connect knolo-mcp: %w", err)
	}

	listed, err := session.ListTools(ctx, &mcp.ListToolsParams{})
	if err != nil {
		session.Close()
		return fmt.Errorf("list tools: %w", err)
	}
	var names []string
	for _, tool := range listed.Tools {
		names = append(names, tool.Name)
	}
	sort.Strings(names)
	if !slices.Equal(names, expectedTools) {
		session.Close()
		return fmt.Errorf("unexpected tools: %v", names)
	}

	searchRes, err := session.CallTool(ctx, &mcp.CallToolParams{
		Name:      "knolo_search",
		Arguments: map[string]any{"query": "enterprise refunds", "limit": 4},
	})
	if err != nil {
		session.Close()
		return fmt.Errorf("knolo_search: %w", err)
	}
	searchData, err := parseToolJSON(searchRes, "knolo_search")
	if err != nil {
		session.Close()
		return err
	}
	hits, ok := searchData["hits"].([]any)
	if !ok || len(hits) != 1 {
		session.Close()
		return fmt.Errorf("unexpected hits: %#v", searchData["hits"])
	}
	hit, ok := hits[0].(map[string]any)
	if !ok {
		session.Close()
		return errors.New("invalid hit object")
	}
	excerpt, _ := hit["excerpt"].(string)
	if !strings.Contains(excerpt, "Annual enterprise refunds") {
		session.Close()
		return fmt.Errorf("unexpected excerpt: %q", excerpt)
	}
	imageID, _ := hit["imageId"].(string)
	stateRoot, _ := hit["stateRoot"].(string)
	objectID, _ := hit["objectId"].(string)
	if imageID == "" || stateRoot == "" || objectID == "" {
		session.Close()
		return fmt.Errorf("missing hit identity fields: %#v", hit)
	}

	receipts, ok := searchData["receipts"].([]any)
	if !ok || len(receipts) == 0 {
		session.Close()
		return errors.New("missing receipts in search result")
	}
	firstReceipt, _ := receipts[0].(map[string]any)
	receiptID, _ := firstReceipt["receiptId"].(string)
	if receiptID == "" {
		session.Close()
		return errors.New("missing receiptId")
	}

	cfgBytes, err := os.ReadFile(configPath)
	if err != nil {
		session.Close()
		return err
	}
	var cfg struct {
		AuditDir string `json:"auditDir"`
	}
	if err := json.Unmarshal(cfgBytes, &cfg); err != nil {
		session.Close()
		return err
	}
	receiptBytes, err := os.ReadFile(filepath.Join(cfg.AuditDir, receiptID+".json"))
	if err != nil {
		session.Close()
		return fmt.Errorf("read receipt on disk: %w", err)
	}
	var receipt struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(receiptBytes, &receipt); err != nil {
		session.Close()
		return err
	}
	if receipt.Version != "openclaw-knolo-query-v1" {
		session.Close()
		return fmt.Errorf("unexpected receipt version: %q", receipt.Version)
	}

	getRes, err := session.CallTool(ctx, &mcp.CallToolParams{
		Name: "knolo_get",
		Arguments: map[string]any{
			"imageId":   imageID,
			"stateRoot": stateRoot,
			"objectId":  objectID,
		},
	})
	if err != nil {
		session.Close()
		return fmt.Errorf("knolo_get: %w", err)
	}
	getData, err := parseToolJSON(getRes, "knolo_get")
	if err != nil {
		session.Close()
		return err
	}
	content, _ := getData["content"].(string)
	if !strings.Contains(content, "Annual enterprise refunds") {
		session.Close()
		return fmt.Errorf("unexpected knolo_get content: %q", content)
	}

	verifyRes, err := session.CallTool(ctx, &mcp.CallToolParams{
		Name:      "knolo_verify",
		Arguments: map[string]any{"imageId": imageID},
	})
	if err != nil {
		session.Close()
		return fmt.Errorf("knolo_verify: %w", err)
	}
	verifyData, err := parseToolJSON(verifyRes, "knolo_verify")
	if err != nil {
		session.Close()
		return err
	}
	results, ok := verifyData["results"].([]any)
	if !ok || len(results) != 1 {
		session.Close()
		return fmt.Errorf("unexpected knolo_verify results: %#v", verifyData)
	}
	v0, _ := results[0].(map[string]any)
	if v0["imageId"] != imageID || v0["stateRoot"] != stateRoot || v0["valid"] != true {
		session.Close()
		return fmt.Errorf("knolo_verify failed: %#v", v0)
	}

	if err := session.Close(); err != nil {
		return fmt.Errorf("close session: %w", err)
	}
	if err := assertAuditUnavailable(ctx, configPath); err != nil {
		return err
	}

	summary := map[string]any{
		"tools":               names,
		"objectId":            objectID,
		"excerpt":             excerpt,
		"receiptId":           receiptID,
		"verified":            true,
		"auditFailureChecked": true,
		"modelCalled":         false,
	}
	out, err := json.Marshal(summary)
	if err != nil {
		return err
	}
	fmt.Println(string(out))
	return nil
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
