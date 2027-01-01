// Search and read run in separate tRPC-Agent-Go hosts. Only the reference
// crosses the process boundary. The reader fetches its own copy of the line.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"trpc.group/trpc-go/trpc-agent-go/tool"
	"trpc.group/trpc-go/trpc-agent-go/tool/mcp"
	protocol "trpc.group/trpc-go/trpc-mcp-go"
)

type reference struct {
	ImageID   string `json:"imageId"`
	ObjectID  string `json:"objectId"`
	StateRoot string `json:"stateRoot"`
}

// A successful transport call can still carry a Knolo error. Use the
// framework's result flag before treating the MCP text as a JSON payload.
func call(ctx context.Context, fn tool.CallableTool, args, out any) error {
	data, err := json.Marshal(args)
	if err != nil {
		return err
	}
	value, err := fn.Call(ctx, data)
	if err != nil {
		return err
	}
	result, ok := value.(interface {
		GetCallbackResult() any
		RetryResultError() bool
	})
	if !ok {
		return errors.New("expected a tRPC MCP result")
	}
	blocks, ok := result.GetCallbackResult().([]protocol.Content)
	if !ok || len(blocks) != 1 {
		return errors.New("expected one Knolo content block")
	}
	text, ok := blocks[0].(protocol.TextContent)
	if !ok {
		return errors.New("expected a Knolo text block")
	}
	if result.RetryResultError() {
		return errors.New(text.Text)
	}
	return json.Unmarshal([]byte(text.Text), out)
}

func firstLine(ctx context.Context, get tool.CallableTool, ref reference) (string, error) {
	var line strings.Builder
	for range 32 {
		request := struct {
			reference
			Start int `json:"start"`
		}{ref, line.Len()}
		var page struct {
			reference
			Start, End int
			Content    string
		}
		if err := call(ctx, get, request, &page); err != nil {
			return "", err
		}
		if page.reference != ref || page.Start != request.Start ||
			page.End <= page.Start || page.End-page.Start != len(page.Content) {
			return "", errors.New("page does not continue this object")
		}
		// Both the cursor and Builder.Len count bytes, even when a page
		// ends early to avoid splitting a character.
		part, _, done := strings.Cut(page.Content, "\n")
		line.WriteString(part)
		if done {
			return line.String(), nil
		}
	}
	return "", errors.New("no complete instruction within 32 pages")
}

func run(ctx context.Context) error {
	if len(os.Args) != 3 || (os.Args[2] != "search" && os.Args[2] != "get") {
		return errors.New("usage: handoff <knolo-mcp.json> search|get")
	}
	name := "knolo_" + os.Args[2]
	set := mcp.NewMCPToolSet(mcp.ConnectionConfig{
		Transport: "stdio", Command: "node",
		Args:    []string{"../../packages/mcp/bin/knolo-mcp.mjs", "--config", os.Args[1]},
		Timeout: 10 * time.Second,
	}, mcp.WithToolFilterFunc(tool.NewIncludeToolNamesFilter(name)))
	defer set.Close()
	if err := set.Init(ctx); err != nil {
		return err
	}
	tools := set.Tools(ctx)
	if len(tools) != 1 || tools[0].Declaration().Name != name {
		return fmt.Errorf("expected only %s", name)
	}
	fn, ok := tools[0].(tool.CallableTool)
	if !ok {
		return fmt.Errorf("%s is not callable", name)
	}
	if name == "knolo_search" {
		var result struct {
			Hits []struct {
				reference
				ReceiptID string `json:"receiptId"`
			}
		}
		args := map[string]any{"query": "dispatch", "limit": 1}
		if err := call(ctx, fn, args, &result); err != nil {
			return err
		}
		if len(result.Hits) != 1 {
			return errors.New("expected one dispatch instruction")
		}
		return json.NewEncoder(os.Stdout).Encode(result.Hits[0])
	}
	var ref reference
	if err := json.NewDecoder(os.Stdin).Decode(&ref); err != nil {
		return err
	}
	line, err := firstLine(ctx, fn, ref)
	if err != nil {
		return err
	}
	_, err = fmt.Fprintln(os.Stdout, line)
	return err
}

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	err := run(ctx)
	cancel()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
