package lookup

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/gollem-dev/gollem"
	"github.com/gollem-dev/gollem/mock"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// Use the existing Glama image and allow-list. Only the config and audit
// records are new. No model, npm downloads or shared audit path at runtime.
func demo(t *testing.T, ctx context.Context, audit string) Handbook {
	t.Helper()
	dir := t.TempDir()
	src, err := filepath.Abs("../glama")
	if err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(src, "pins.json"))
	if err != nil {
		t.Fatal(err)
	}
	pin := Pin{ImageID: "glama-demo"}
	if err := json.Unmarshal(data, &pin); err != nil {
		t.Fatal(err)
	}
	config, err := json.Marshal(map[string]any{
		"agentId": "mcp", "auditDir": audit,
		"mounts": []any{map[string]any{
			"id": pin.ImageID, "path": filepath.Join(src, "demo.v5"),
			"sha256": pin.SHA256, "stateRoot": pin.StateRoot,
			"policyPath": filepath.Join(src, "policy.json"),
			"agents":     []string{"mcp"}, "principal": "mcp:reader",
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "knolo.json")
	if err := os.WriteFile(path, config, 0600); err != nil {
		t.Fatal(err)
	}
	cmd := exec.CommandContext(ctx, "node", "../../packages/mcp/bin/knolo-mcp.mjs", "--config", path)
	cmd.Stderr = os.Stderr
	client := mcp.NewClient(&mcp.Implementation{Name: "gollem-example", Version: "1.0.0"}, nil)
	session, err := client.Connect(ctx, &mcp.CommandTransport{Command: cmd}, nil)
	if err != nil {
		t.Fatalf("connect (build @knolo/core and @knolo/mcp first): %v", err)
	}
	t.Cleanup(func() {
		if err := session.Close(); err != nil {
			t.Error(err)
		}
		if cmd.ProcessState == nil || !cmd.ProcessState.Success() {
			t.Error("stdio child did not exit cleanly")
		}
	})
	return Handbook{Session: session, Pin: pin}
}

func TestGollem(t *testing.T) {
	// t.Context is cancelled before cleanups. Keep the command alive until
	// the session has closed its pipes and waited for the child to exit.
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	audit := t.TempDir()
	h := demo(t, ctx, audit)
	t.Run("agent retry", func(t *testing.T) { retry(t, ctx, h) })
	var tools gollem.ToolSet = h
	specs, err := tools.Specs(ctx)
	if err != nil || len(specs) != 1 || specs[0].Name != tool {
		t.Fatalf("unexpected tools: %v, %v", specs, err)
	}
	if err := specs[0].Validate(); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct{ query, status, match string }{
		{"refunds", "hit", "all"},
		{"refunds moonquartz", "review", "partial"},
		{"moonquartz", "miss", "none"},
	} {
		t.Run(tc.status, func(t *testing.T) {
			args := map[string]any{"query": tc.query}
			if err := specs[0].ValidateArgs(args); err != nil {
				t.Fatal(err)
			}
			got, err := tools.Run(ctx, tool, args)
			if err != nil {
				t.Fatal(err)
			}
			id, _ := got["receiptId"].(string)
			if got["status"] != tc.status || got["match"] != tc.match || id == "" || got["stateRoot"] != h.Pin.StateRoot {
				t.Fatalf("wrong result: %v", got)
			}
			if !regexp.MustCompile(`^qr_[a-f0-9]{24}$`).MatchString(id) {
				t.Fatalf("invalid receipt ID %q", id)
			}
			raw, err := os.ReadFile(filepath.Join(audit, id+".json"))
			if err != nil {
				t.Fatal(err)
			}
			var record struct{ ReceiptID, Query, ImageID, StateRoot, ByteSHA256, Match string }
			if err := json.Unmarshal(raw, &record); err != nil {
				t.Fatal(err)
			}
			if record.ReceiptID != id || record.Query != tc.query || record.Match != tc.match ||
				record.ImageID != h.Pin.ImageID || record.ByteSHA256 != h.Pin.SHA256 || record.StateRoot != h.Pin.StateRoot {
				t.Fatalf("receipt does not describe this lookup: %+v", record)
			}
			if tc.status == "hit" {
				text, _ := got["excerpt"].(string)
				if !strings.Contains(text, "within 30 days") || got["objectId"] == nil {
					t.Fatalf("missing evidence: %v", got)
				}
			} else if got["excerpt"] != nil || got["objectId"] != nil {
				t.Fatalf("unexpected evidence: %v", got)
			}
		})
	}
	for _, tc := range []struct {
		name   string
		change func(*Pin)
	}{
		{"unmounted", func(p *Pin) { p.ImageID = "missing" }},
		{"different bytes", func(p *Pin) { p.SHA256 = strings.Repeat("0", 64) }},
		{"different state", func(p *Pin) { p.StateRoot = "sha256-" + strings.Repeat("0", 64) }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			other := h
			tc.change(&other.Pin)
			got, err := other.Run(ctx, tool, map[string]any{"query": "refunds"})
			if err == nil || got != nil {
				t.Fatalf("expected error without a result: %v, %v", got, err)
			}
		})
	}
}

func TestNoCallerOverrides(t *testing.T) {
	for _, args := range []map[string]any{
		{"query": "refunds", "imageIds": []string{"other"}},
		{"query": "  "}, {"query": 2},
	} {
		if out, err := (Handbook{}).Run(t.Context(), tool, args); err == nil || out != nil || !strings.Contains(err.Error(), "query") {
			t.Fatalf("accepted invalid input: %v, %v", out, err)
		}
	}
}

func TestReceiptBinding(t *testing.T) {
	p := Pin{ImageID: "book", StateRoot: "root"}
	b := binding{ImageID: "book", StateRoot: "root", PlanRoot: "plan", ResultRoot: "result", ReceiptID: "first", Match: "all"}
	r := searchResult{Version: 1, Receipts: []binding{b}, Hits: []hit{{b, "obj", "excerpt"}}}
	if _, err := p.read(r); err != nil {
		t.Fatal(err)
	}
	r.Hits[0].ReceiptID = "second"
	if got, err := p.read(r); err == nil || got != nil {
		t.Fatal("mixed receipts accepted")
	}
	r.Receipts[0].Match = "none"
	r.Hits = nil
	if got, err := p.read(r); err == nil || got != nil {
		t.Fatal("missing hits treated as a miss")
	}
}

// Script the model only. Gollem handles dispatch, the retry and both
// function responses. Both searches go to the local stdio server.
func retry(t *testing.T, ctx context.Context, h Handbook) {
	ask := func(id, query string) *gollem.Response {
		return &gollem.Response{FunctionCalls: []*gollem.FunctionCall{{
			ID: id, Name: tool, Arguments: map[string]any{"query": query},
		}}}
	}
	var citation string
	session := &mock.SessionMock{
		GenerateFunc: func(_ context.Context, input []gollem.Input, _ ...gollem.GenerateOption) (*gollem.Response, error) {
			if len(input) != 1 {
				return nil, fmt.Errorf("unexpected input length %d", len(input))
			}
			switch in := input[0].(type) {
			case gollem.Text:
				return ask("wide", "refunds moonquartz"), nil
			case gollem.FunctionResponse:
				if in.ID == "wide" && in.Data["status"] == "review" && in.Data["excerpt"] == nil {
					return ask("narrow", "refunds"), nil
				}
				if in.ID == "narrow" && in.Data["status"] == "hit" {
					citation, _ = in.Data["receiptId"].(string)
					return &gollem.Response{Texts: []string{citation}}, nil
				}
			}
			return nil, fmt.Errorf("unexpected model input: %v", input)
		},
	}
	client := &mock.LLMClientMock{NewSessionFunc: func(context.Context, ...gollem.SessionOption) (gollem.Session, error) {
		return session, nil
	}}
	a := gollem.New(client, gollem.WithToolSets(h), gollem.WithLoopLimit(4))
	answer, err := a.Execute(ctx, gollem.Text("Find the refund policy"))
	if err != nil {
		t.Fatal(err)
	}
	if citation == "" || len(answer.Texts) != 1 || answer.Texts[0] != citation {
		t.Fatalf("missing citation: %v", answer.Texts)
	}
}
