package knolo

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/cloudwego/eino-ext/components/tool/mcp/officialmcp"
	"github.com/cloudwego/eino/compose"
	"github.com/cloudwego/eino/schema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type mount struct {
	ID, SHA256, StateRoot string
}

type fixture struct {
	Mounts   []mount
	AuditDir string
}

func loadJSON[T any](t *testing.T, file string) T {
	t.Helper()
	data, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	var v T
	if err := json.Unmarshal(data, &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func encode(t *testing.T, v any) string {
	t.Helper()
	data, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func start(t *testing.T, blockAudit bool) (context.Context, *mcp.ClientSession, *compose.ToolsNode, fixture) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	t.Cleanup(cancel)
	dir := filepath.Join(t.TempDir(), "退货 rules")
	if out, err := exec.CommandContext(ctx, "node", "fixture.mjs", dir).CombinedOutput(); err != nil {
		t.Fatalf("fixture: %v\n%s", err, out)
	}
	config := filepath.Join(dir, "knolo-mcp.json")
	cfg := loadJSON[fixture](t, config)
	if blockAudit {
		// A regular file cannot hold receipts, even when tests run as root.
		if err := os.WriteFile(cfg.AuditDir, nil, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	session, err := Connect(ctx, "../../packages/mcp/bin/knolo-mcp.mjs", config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := session.Close(); err != nil {
			t.Error(err)
		}
	})
	base, err := ReaderTools(ctx, session)
	if err != nil {
		t.Fatal(err)
	}
	node, err := compose.NewToolNode(ctx, &compose.ToolsNodeConfig{Tools: base})
	if err != nil {
		t.Fatal(err)
	}
	return ctx, session, node, cfg
}

// Supply the tool call a model would normally generate.
func request(t *testing.T, name string, args any) *schema.Message {
	t.Helper()
	return schema.AssistantMessage("", []schema.ToolCall{{
		ID: "call-1", Type: "function",
		Function: schema.FunctionCall{Name: name, Arguments: encode(t, args)},
	}})
}

func invoke[T any](t *testing.T, ctx context.Context, node *compose.ToolsNode, name string, args any) T {
	t.Helper()
	out, err := node.Invoke(ctx, request(t, name, args))
	if err != nil {
		t.Fatal(err)
	}
	if len(out) != 1 || out[0].Role != schema.Tool || out[0].ToolCallID != "call-1" || out[0].ToolName != name {
		t.Fatal("Eino did not route the result to the original tool call")
	}
	var result struct{ StructuredContent *T }
	if err := json.Unmarshal([]byte(out[0].Content), &result); err != nil {
		t.Fatal(err)
	}
	if result.StructuredContent == nil {
		t.Fatal("missing structuredContent")
	}
	return *result.StructuredContent
}

func requireRejection(t *testing.T, ctx context.Context, node *compose.ToolsNode, name string, args any, code string) {
	t.Helper()
	out, err := node.Invoke(ctx, request(t, name, args))
	if len(out) != 0 || !officialmcp.IsErrorKind(err, officialmcp.ErrorKindServerToolError) ||
		!strings.Contains(err.Error(), code) {
		t.Fatalf("expected server tool error %s, got %v, %v", code, out, err)
	}
}

func TestPinnedReader(t *testing.T) {
	ctx, session, node, cfg := start(t, false)
	if len(cfg.Mounts) != 1 {
		t.Fatal("expected one fixture mount")
	}
	pin := cfg.Mounts[0]
	verify, err := session.CallTool(ctx, &mcp.CallToolParams{Name: "knolo_verify", Arguments: map[string]any{}})
	if err != nil {
		t.Fatal(err)
	}
	var report struct {
		Results []struct {
			Valid                          bool
			ImageID, ByteSHA256, StateRoot string
		}
	}
	if err := json.Unmarshal([]byte(encode(t, verify.StructuredContent)), &report); err != nil {
		t.Fatal(err)
	}
	if verify.IsError || len(report.Results) != 1 {
		t.Fatal("verification failed")
	}
	v := report.Results[0]
	if !v.Valid || v.ImageID != pin.ID || v.ByteSHA256 != pin.SHA256 || v.StateRoot != pin.StateRoot {
		t.Fatal("verified image does not match its pins")
	}

	// The session can verify pins, but the Eino node should not offer this tool.
	if _, err := node.Invoke(ctx, request(t, "knolo_verify", map[string]any{})); err == nil {
		t.Fatal("knolo_verify unexpectedly available to the reader")
	}

	type search struct {
		Hits     []struct{ ImageID, ObjectID, StateRoot, ReceiptID string }
		Receipts []struct{ ReceiptID string }
	}
	found := invoke[search](t, ctx, node, "knolo_search", map[string]string{"query": "return window"})
	if len(found.Hits) != 1 || len(found.Receipts) != 1 {
		t.Fatal("expected one hit and one receipt")
	}
	h := found.Hits[0]
	if h.ImageID != pin.ID || h.StateRoot != pin.StateRoot || h.ObjectID == "" ||
		h.ReceiptID == "" || h.ReceiptID != found.Receipts[0].ReceiptID {
		t.Fatal("unexpected search provenance")
	}
	files, err := os.ReadDir(cfg.AuditDir)
	if err != nil || len(files) != 1 {
		t.Fatalf("expected one audit file, got %d, %v", len(files), err)
	}
	type receipt struct {
		ReceiptID, StateRoot string
		Returned             []struct{ ObjectID string }
	}
	record := loadJSON[receipt](t, filepath.Join(cfg.AuditDir, files[0].Name()))
	if record.ReceiptID != h.ReceiptID || record.StateRoot != h.StateRoot ||
		len(record.Returned) != 1 || record.Returned[0].ObjectID != h.ObjectID {
		t.Fatal("on-disk receipt does not match search")
	}

	const want = "Return window 🚚 收货后 14 天内。"
	type page struct {
		ImageID, ObjectID, StateRoot, Content string
		Start, End                            int
	}
	args := map[string]any{"imageId": h.ImageID, "objectId": h.ObjectID, "stateRoot": h.StateRoot, "end": len(want)}
	var got strings.Builder
	for start := 0; start < len(want); {
		args["start"] = start
		p := invoke[page](t, ctx, node, "knolo_get", args)
		if p.ImageID != h.ImageID || p.ObjectID != h.ObjectID || p.StateRoot != h.StateRoot ||
			p.Start != start || p.End <= start || p.End > len(want) ||
			p.End-start > 16 || len(p.Content) != p.End-start {
			t.Fatalf("invalid page at byte %d", start)
		}
		if start == 0 && p.End != 14 {
			t.Fatalf("first page ended at %d, want 14", p.End)
		}
		got.WriteString(p.Content)
		start = p.End // The server can shorten a page at a UTF-8 boundary.
	}
	if got.String() != want {
		t.Fatalf("read %q, want %q", got.String(), want)
	}

	args["stateRoot"] = "sha256-" + strings.Repeat("0", 64)
	requireRejection(t, ctx, node, "knolo_get", args, "STATE_ROOT_MISMATCH")
}

func TestSearchRequiresAudit(t *testing.T) {
	ctx, _, node, _ := start(t, true)
	requireRejection(t, ctx, node, "knolo_search", map[string]string{"query": "return window"}, "AUDIT_UNAVAILABLE")
}
