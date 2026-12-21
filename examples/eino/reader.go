// Package knolo shows how to use a local Knolo mount from an Eino application.
package knolo

import (
	"context"
	"fmt"
	"os/exec"

	"github.com/cloudwego/eino-ext/components/tool/mcp/officialmcp"
	"github.com/cloudwego/eino/components/tool"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// Connect starts a trusted Knolo MCP entry point. Keep the session open while
// using its tools and call Close when done to stop the local server.
func Connect(ctx context.Context, entryPoint, config string) (*mcp.ClientSession, error) {
	client := mcp.NewClient(&mcp.Implementation{Name: "eino-reader", Version: "1.0.0"}, nil)
	return client.Connect(ctx, &mcp.CommandTransport{
		Command: exec.Command("node", entryPoint, "--config", config),
	}, nil)
}

// ReaderTools keeps knolo_verify and knolo_status on the application side.
// The server still enforces the mount policy for each request.
func ReaderTools(ctx context.Context, session *mcp.ClientSession) ([]tool.BaseTool, error) {
	tools, err := officialmcp.GetTools(ctx, &officialmcp.Config{
		Cli:           session,
		ServerName:    "knolo",
		ToolNameList:  []string{"knolo_search", "knolo_get"},
		ListToolsMode: officialmcp.ListToolsAllPages,
		ResultPolicy:  &officialmcp.ResultPolicy{IncludeStructuredContent: true},
	})
	if err != nil {
		return nil, err
	}
	if len(tools) != 2 {
		return nil, fmt.Errorf("expected both knolo_search and knolo_get, found %d tools", len(tools))
	}
	return tools, nil
}
