// Minimal Go MCP stdio client using github.com/mark3labs/mcp-go for
// @knolo/mcp@0.2.7. Launches Knolo over stdio, verifies the pinned image,
// lists the four read-only tools (knolo_get, knolo_search, knolo_status,
// knolo_verify), and runs knolo_search without calling a model API.
//
// A receipt is an integrity check. It does not mean a claim is proven.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/mark3labs/mcp-go/client"
	"github.com/mark3labs/mcp-go/mcp"
)

const pinnedPackage = "@knolo/mcp@0.2.7"

func resolveLauncher() (string, []string, error) {
	configPath := strings.TrimSpace(os.Getenv("KNOLO_MCP_CONFIG"))
	if configPath == "" || !filepath.IsAbs(configPath) {
		return "", nil, fmt.Errorf("KNOLO_MCP_CONFIG must be set to an absolute path")
	}

	if customCmd := strings.TrimSpace(os.Getenv("KNOLO_MCP_COMMAND")); customCmd != "" {
		var customArgs []string
		if rawArgs := strings.TrimSpace(os.Getenv("KNOLO_MCP_ARGS")); rawArgs != "" {
			if err := json.Unmarshal([]byte(rawArgs), &customArgs); err != nil {
				return "", nil, fmt.Errorf("KNOLO_MCP_ARGS must be a JSON string array: %w", err)
			}
		}
		customArgs = append(customArgs, "--config", configPath)
		return customCmd, customArgs, nil
	}

	return "npx", []string{"-y", pinnedPackage, "--config", configPath}, nil
}

func main() {
	cmd, args, err := resolveLauncher()
	if err != nil {
		log.Fatalf("knolo-mcp-go: %v", err)
	}

	mcpClient, err := client.NewStdioMCPClient(cmd, nil, args...)
	if err != nil {
		log.Fatalf("failed to start Knolo MCP stdio server: %v", err)
	}
	defer mcpClient.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	initReq := mcp.InitializeRequest{}
	initReq.Params.ProtocolVersion = mcp.LATEST_PROTOCOL_VERSION
	initReq.Params.ClientInfo = mcp.Implementation{
		Name:    "knolo-mcp-go-example",
		Version: "0.1.0",
	}
	if _, err := mcpClient.Initialize(ctx, initReq); err != nil {
		log.Fatalf("MCP initialize failed: %v", err)
	}

	toolsRes, err := mcpClient.ListTools(ctx, mcp.ListToolsRequest{})
	if err != nil {
		log.Fatalf("tools/list failed: %v", err)
	}
	toolNames := make([]string, 0, len(toolsRes.Tools))
	for _, t := range toolsRes.Tools {
		toolNames = append(toolNames, t.Name)
	}
	sort.Strings(toolNames)

	required := []string{"knolo_get", "knolo_search", "knolo_status", "knolo_verify"}
	for _, reqName := range required {
		found := false
		for _, got := range toolNames {
			if got == reqName {
				found = true
				break
			}
		}
		if !found {
			log.Fatalf("missing required Knolo tool: %s", reqName)
		}
	}

	verifyReq := mcp.CallToolRequest{}
	verifyReq.Params.Name = "knolo_verify"
	verifyReq.Params.Arguments = map[string]any{}
	verifyRes, err := mcpClient.CallTool(ctx, verifyReq)
	if err != nil {
		log.Fatalf("knolo_verify failed: %v", err)
	}

	searchReq := mcp.CallToolRequest{}
	searchReq.Params.Name = "knolo_search"
	searchReq.Params.Arguments = map[string]any{
		"query": "enterprise refunds",
		"limit": 3,
	}
	searchRes, err := mcpClient.CallTool(ctx, searchReq)
	if err != nil {
		log.Fatalf("knolo_search failed: %v", err)
	}

	out, err := json.MarshalIndent(map[string]any{
		"host":        "mcp-go",
		"modelCalled": false,
		"tools":       toolNames,
		"verify":      verifyRes,
		"search":      searchRes,
		"note":        "A receipt is an integrity check. It does not mean a claim is proven.",
	}, "", "  ")
	if err != nil {
		log.Fatalf("json marshal failed: %v", err)
	}
	fmt.Println(string(out))
}
