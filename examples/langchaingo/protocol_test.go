// SPDX-License-Identifier: Apache-2.0
package knolo

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// Use a controlled SDK peer for protocol edge cases, alongside TestLocal's
// real stdio server. No sleeps are used to guess whether a call has started.
func TestPeer(t *testing.T) {
	ctx, stop := context.WithTimeout(t.Context(), 10*time.Second)
	defer stop()
	started := make(chan struct{})
	canceled := make(chan struct{})
	server := mcp.NewServer(&mcp.Implementation{Name: "peer", Version: "1"}, nil)
	add := func(name string) {
		mcp.AddTool(server, &mcp.Tool{Name: name}, func(call context.Context, _ *mcp.CallToolRequest, _ struct{}) (*mcp.CallToolResult, any, error) {
			if name == "knolo_search" {
				close(started)
				select {
				case <-call.Done():
					close(canceled)
					return nil, nil, call.Err()
				case <-ctx.Done():
					return nil, nil, ctx.Err()
				}
			}
			return &mcp.CallToolResult{IsError: true, Content: []mcp.Content{&mcp.TextContent{Text: "synthetic failure"}}}, nil, nil
		})
	}
	for _, name := range []string{"knolo_get", "knolo_search", "knolo_status", "unrelated"} {
		add(name)
	}
	a, b := mcp.NewInMemoryTransports()
	peer, err := server.Connect(ctx, a, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer peer.Close()
	client := mcp.NewClient(&mcp.Implementation{Name: "test", Version: "1"}, nil)
	s, err := client.Connect(ctx, b, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if got, err := Tools(ctx, s); got != nil || err == nil || !strings.Contains(err.Error(), "knolo_verify") {
		t.Fatalf("missing required tool: %v %v", got, err)
	}
	add("knolo_verify")
	registered, err := Tools(ctx, s)
	if err != nil || len(registered) != 4 {
		t.Fatalf("registration: %v %v", registered, err)
	}
	for _, tool := range registered {
		switch tool.Name() {
		case "unrelated":
			t.Fatal("unexpected tool exposed")
		case "knolo_get":
			text, err := tool.Call(ctx, "{}")
			if text != "" || err == nil || err.Error() != "knolo_get returned a tool error" {
				t.Fatalf("isError: %q %v", text, err)
			}
		case "knolo_search":
			request, cancel := context.WithCancel(ctx)
			defer cancel()
			result := make(chan error, 1)
			go func() { _, err := tool.Call(request, "{}"); result <- err }()
			select {
			case <-started:
				cancel()
			case <-ctx.Done():
				t.Fatal("server never received search")
			}
			select {
			case err := <-result:
				if !errors.Is(err, context.Canceled) {
					t.Fatalf("cancellation: %v", err)
				}
			case <-ctx.Done():
				t.Fatal("client did not return")
			}
			select {
			case <-canceled:
			case <-ctx.Done():
				t.Fatal("peer did not receive cancellation")
			}
		}
	}
}
