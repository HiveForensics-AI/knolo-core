// SPDX-License-Identifier: Apache-2.0
package knolo

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/tmc/langchaingo/tools"
)

type adapter struct {
	session *mcp.ClientSession
	spec    *mcp.Tool
}

func (a adapter) Name() string        { return a.spec.Name }
func (a adapter) Description() string { return a.spec.Description }

func (a adapter) Call(ctx context.Context, input string) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	var args map[string]any
	if err := json.Unmarshal([]byte(input), &args); err != nil || args == nil {
		return "", errors.New("expected a JSON argument object")
	}
	result, err := a.session.CallTool(ctx, &mcp.CallToolParams{Name: a.Name(), Arguments: args})
	if err != nil {
		return "", err
	}
	if result.IsError {
		return "", fmt.Errorf("%s returned a tool error", a.Name())
	}
	if result.StructuredContent == nil {
		return "", errors.New("missing structured content")
	}
	data, err := json.Marshal(result.StructuredContent)
	return string(data), err
}

// Tools exposes only the four read-only Knolo methods to a LangChainGo agent.
func Tools(ctx context.Context, s *mcp.ClientSession) ([]tools.Tool, error) {
	wanted := map[string]bool{"knolo_get": true, "knolo_status": true, "knolo_search": true, "knolo_verify": true}
	var out []tools.Tool
	for spec, err := range s.Tools(ctx, nil) {
		if err != nil {
			return nil, err
		}
		if wanted[spec.Name] {
			out = append(out, adapter{s, spec})
			delete(wanted, spec.Name)
		}
	}
	if len(wanted) > 0 {
		return nil, fmt.Errorf("missing tools: %v", wanted)
	}
	return out, nil
}
