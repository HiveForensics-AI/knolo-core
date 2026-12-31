// SPDX-License-Identifier: Apache-2.0
package knolo

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/tmc/langchaingo/agents"
	"github.com/tmc/langchaingo/chains"
	"github.com/tmc/langchaingo/schema"
	"github.com/tmc/langchaingo/tools"
)

// One deterministic action per request, with no model.
type reviewer struct{ registered []tools.Tool }

func (r reviewer) GetTools() []tools.Tool { return r.registered }
func (reviewer) GetInputKeys() []string   { return []string{"name", "args"} }
func (reviewer) GetOutputKeys() []string  { return []string{"output"} }
func (reviewer) Plan(_ context.Context, steps []schema.AgentStep, in map[string]string, _ ...chains.ChainCallOption) ([]schema.AgentAction, *schema.AgentFinish, error) {
	if len(steps) == 0 {
		return []schema.AgentAction{{Tool: in["name"], ToolInput: in["args"]}}, nil, nil
	}
	return nil, &schema.AgentFinish{ReturnValues: map[string]any{"output": steps[0].Observation}}, nil
}

func TestLocal(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 45*time.Second)
	defer cancel()
	home := t.TempDir()
	if out, err := exec.CommandContext(ctx, "node", "fixture.mjs", home).CombinedOutput(); err != nil {
		t.Fatalf("%s %v", out, err)
	}
	config := filepath.Join(home, ".knolo/box/knolo-mcp-shared.json")
	for _, path := range []string{config, filepath.Join(home, "bad.json"), config} {
		t.Run(filepath.Base(path), func(t *testing.T) {
			server := os.Getenv("MCP_BIN")
			if server == "" {
				server = "../../packages/mcp/bin/knolo-mcp.mjs"
			}
			cmd := exec.CommandContext(ctx, "node", server, "--config", path)
			var stderr bytes.Buffer
			cmd.Stderr = &stderr
			defer func() {
				if cmd.ProcessState == nil {
					t.Error("child not reaped")
				} else {
					t.Log("child exited", cmd.ProcessState)
				}
			}()
			client := mcp.NewClient(&mcp.Implementation{Name: "reviewer", Version: "1"}, nil)
			s, err := client.Connect(ctx, &mcp.CommandTransport{Command: cmd}, nil)
			if s != nil {
				defer s.Close()
			}
			if path != config {
				if err == nil || !strings.Contains(stderr.String(), "does not match its SHA-256 pin") {
					t.Fatalf("wrong pin: %v %s", err, stderr.String())
				}
				t.Log("wrong pin rejected")
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			registered, err := Tools(ctx, s)
			if err != nil {
				t.Fatal(err)
			}
			canceled, stop := context.WithCancel(ctx)
			stop()
			if _, err := registered[0].Call(canceled, "{}"); !errors.Is(err, context.Canceled) {
				t.Fatal("lost cancellation")
			}
			if _, err := registered[0].Call(ctx, "[]"); err == nil {
				t.Fatal("accepted array")
			}
			executor := agents.NewExecutor(reviewer{registered})
			call := func(name, args string) map[string]any {
				res, err := executor.Call(ctx, map[string]any{"name": "knolo_" + name, "args": args})
				if err != nil {
					t.Fatal(err)
				}
				var body map[string]any
				if err = json.Unmarshal([]byte(res["output"].(string)), &body); err != nil {
					t.Fatal(err)
				}
				return body
			}
			root := call("status", "{}")["mounts"].([]any)[0].(map[string]any)["stateRoot"]
			if call("verify", `{"imageId":"skills"}`)["results"].([]any)[0].(map[string]any)["valid"] != true {
				t.Fatal("invalid mount")
			}
			result := call("search", `{"query":"DX619","limit":1}`)
			hit := result["hits"].([]any)[0].(map[string]any)
			receipt := result["receipts"].([]any)[0].(map[string]any)
			const target = "sha256-ebc4ada5dbd6350d7b0460d70fe90a8a66f0972f5de57032e21d1fb1e63321be"
			if hit["objectId"] != target || receipt["stateRoot"] != root || hit["stateRoot"] != root || hit["receiptId"] != receipt["receiptId"] || !strings.HasPrefix(receipt["receiptId"].(string), "qr_") {
				t.Fatal(result)
			}
			args, _ := json.Marshal(map[string]any{"imageId": "skills", "objectId": target, "stateRoot": root})
			doc := call("get", string(args))["content"].(string)
			const quote = "Dispatch note DX619 revision 2 requires a cobalt tag."
			if !strings.Contains(doc, quote) || !strings.Contains(hit["excerpt"].(string), quote) || strings.Contains(doc, strings.ReplaceAll(quote, "cobalt", "silver")) {
				t.Fatal(doc)
			}
			t.Log(target, receipt["receiptId"], "quote and cancellation checks passed")
		})
	}
}
