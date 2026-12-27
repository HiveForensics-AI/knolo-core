// Package lookup exposes one pinned Knolo image as a Gollem tool.
package lookup

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/gollem-dev/gollem"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// Pin comes from the host, independent of the tool arguments and server replies.
type Pin struct {
	ImageID   string
	SHA256    string
	StateRoot string
}

// Handbook borrows the host's MCP session. The host closes it after the run.
type Handbook struct {
	Session *mcp.ClientSession
	Pin     Pin
}

var _ gollem.ToolSet = Handbook{}

const tool = "lookup_handbook"

func (Handbook) Specs(context.Context) ([]gollem.ToolSpec, error) {
	return []gollem.ToolSpec{{
		Name:        tool,
		Description: "Search the pinned handbook. Cite only a hit. A review needs a narrower query. A miss supplies no evidence.",
		Parameters: map[string]*gollem.Parameter{
			"query": {Type: gollem.TypeString, Required: true, Description: "Keywords to find together"},
		},
	}}, nil
}

// Keep the MCP envelope until we have checked IsError. Tool failures can
// arrive with a successful JSON-RPC response and a nil Go error.
func (h Handbook) call(ctx context.Context, name string, args map[string]any, dst any) error {
	reply, err := h.Session.CallTool(ctx, &mcp.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		return fmt.Errorf("%s: %w", name, err)
	}
	if reply == nil || reply.IsError || reply.StructuredContent == nil {
		return fmt.Errorf("%s: no successful structured reply", name)
	}
	data, err := json.Marshal(reply.StructuredContent)
	if err != nil {
		return err
	}
	return json.Unmarshal(data, dst)
}

type binding struct {
	ImageID, StateRoot, PlanRoot, ResultRoot, ReceiptID, Match string
}

type hit struct {
	binding
	ObjectID, Excerpt string
}

type searchResult struct {
	Version  int
	Receipts []binding
	Hits     []hit
}

func (h Handbook) Run(ctx context.Context, name string, args map[string]any) (map[string]any, error) {
	query, ok := args["query"].(string)
	if name != tool || len(args) != 1 || !ok || strings.TrimSpace(query) == "" {
		return nil, errors.New("expected lookup_handbook with just a non-empty query")
	}
	p := h.Pin
	if h.Session == nil || p.ImageID == "" || p.SHA256 == "" || p.StateRoot == "" {
		return nil, errors.New("a session and both image pins are required")
	}
	var verification struct {
		Results []struct {
			ImageID, ByteSHA256, StateRoot string
			Valid, Stale                   bool
		}
	}
	if err := h.call(ctx, "knolo_verify", map[string]any{"imageId": p.ImageID}, &verification); err != nil {
		return nil, err
	}
	if len(verification.Results) != 1 {
		return nil, errors.New("expected one verified image")
	}
	v := verification.Results[0]
	if !v.Valid || v.Stale || v.ImageID != p.ImageID || v.ByteSHA256 != p.SHA256 || v.StateRoot != p.StateRoot {
		return nil, errors.New("pinned image unavailable, changed or stale")
	}

	var found searchResult
	if err := h.call(ctx, "knolo_search", map[string]any{
		"query": query, "imageIds": []string{p.ImageID}, "limit": 1,
	}, &found); err != nil {
		return nil, err
	}
	return p.read(found)
}

func (p Pin) read(r searchResult) (map[string]any, error) {
	if r.Version != 1 || len(r.Receipts) != 1 || r.Hits == nil || len(r.Hits) > 1 {
		return nil, errors.New("expected a v1 single-image search with limit 1")
	}
	b := r.Receipts[0]
	if b.ImageID != p.ImageID || b.StateRoot != p.StateRoot || b.ReceiptID == "" || b.PlanRoot == "" || b.ResultRoot == "" {
		return nil, errors.New("missing or out-of-scope receipt")
	}
	out := map[string]any{"imageId": b.ImageID, "stateRoot": b.StateRoot, "receiptId": b.ReceiptID, "match": b.Match}
	if len(r.Hits) == 0 && b.Match == "none" {
		out["status"] = "miss"
		return out, nil
	}
	if len(r.Hits) != 1 || r.Hits[0].binding != b || r.Hits[0].ObjectID == "" {
		return nil, errors.New("hit and receipt disagree")
	}
	switch b.Match {
	case "all":
		if r.Hits[0].Excerpt == "" {
			return nil, errors.New("empty excerpt")
		}
		out["status"] = "hit"
		out["objectId"] = r.Hits[0].ObjectID
		out["excerpt"] = r.Hits[0].Excerpt
	case "partial", "any":
		out["status"] = "review"
	default:
		return nil, errors.New("unexpected match for a hit")
	}
	return out, nil
}
