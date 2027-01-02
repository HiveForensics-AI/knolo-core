// Command google_adk_go wires one Google ADK for Go agent to a pinned Knolo V5
// Knowledge Image through the @knolo/mcp stdio server.
//
// The toolset launches `npx -y @knolo/mcp@0.2.6 --config <abs path>`. The four
// Knolo tools (knolo_status, knolo_search, knolo_get, knolo_verify) are whatever
// the server advertises; ADK discovers them over MCP at startup.
//
// ADK for Go owns the model. This example does not call one.
//
// Honesty note: this repository's verification for this example is the Node.js
// offline smoke (examples/google_adk_go/smoke.mjs), which exercises the MCP
// server directly. `go build` / `go vet` were NOT executed against this file in
// that smoke run, and no module was downloaded. Treat the Go wiring below as a
// reviewed sketch, not as compiled output.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"google.golang.org/adk/agent"
	"google.golang.org/adk/agent/llmagent"
	"google.golang.org/adk/cmd/launcher"
	"google.golang.org/adk/model/gemini"
	"google.golang.org/adk/tool"
	"google.golang.org/adk/tool/mcptoolset"
	"google.golang.org/genai"
)

const (
	// serverSpec pins the published Knolo MCP server. Bump both here and in
	// mcp.json together; the smoke test asserts the pin matches.
	serverPackage = "@knolo/mcp@0.2.6"

	// configEnv holds an absolute path to knolo-mcp.json. The agent is created
	// only when it is set, so a missing config fails closed instead of running
	// an agent with no evidence tools.
	configEnv = "KNOLO_MCP_CONFIG"

	// modelEnv names the Gemini model used by the host. ADK reads the API key
	// from the host environment; this example never reads it.
	modelEnv = "GOOGLE_GENAI_MODEL"
)

func main() {
	if err := run(context.Background()); err != nil {
		fmt.Fprintf(os.Stderr, "knolo-adk-go: %v\n", err)
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	configPath := os.Getenv(configEnv)
	if configPath == "" {
		return fmt.Errorf("%s must be an absolute path to knolo-mcp.json", configEnv)
	}
	if !filepath.IsAbs(configPath) {
		return fmt.Errorf("%s must be an absolute path, got %q", configEnv, configPath)
	}
	if _, err := os.Stat(configPath); err != nil {
		return fmt.Errorf("%s: %w", configPath, err)
	}

	tools, err := knoloToolset(ctx, configPath)
	if err != nil {
		return err
	}
	defer func() {
		if closeErr := tools.Close(); closeErr != nil {
			fmt.Fprintf(os.Stderr, "knolo-adk-go: closing toolset: %v\n", closeErr)
		}
	}()

	modelName := os.Getenv(modelEnv)
	if modelName == "" {
		modelName = "gemini-2.0-flash"
	}
	model, err := gemini.NewModel(ctx, modelName, &genai.ClientConfig{})
	if err != nil {
		return fmt.Errorf("create model %s: %w", modelName, err)
	}

	rootAgent, err := llmagent.New(llmagent.Config{
		Name:        "google_adk_go",
		Model:       model,
		Description: "Answers questions from a pinned Knolo Knowledge Image.",
		Instruction: "Use the knolo_* tools before answering. Cite the imageId " +
			"and the stateRoot returned by knolo_search. A receipt id is not a " +
			"claim that the answer is true; it records what was read.",
		Tools: []tool.Tool{tools},
	})
	if err != nil {
		return fmt.Errorf("create agent: %w", err)
	}

	return launcher.Run(ctx, launcher.Config{
		Agent:       rootAgent,
		AgentLoader: agent.NewSingleLoader(rootAgent),
	})
}

// knoloToolset starts the Knolo MCP server over stdio and returns a toolset that
// exposes knolo_status, knolo_search, knolo_get, and knolo_verify to the agent.
// The process is a child of this one and is stopped by Close.
func knoloToolset(ctx context.Context, configPath string) (tool.Toolset, error) {
	tools, err := mcptoolset.New(mcptoolset.Config{
		Transport: mcptoolset.StdioTransport{
			Command: "npx",
			Args: []string{
				"-y",
				serverPackage,
				"--config",
				configPath,
			},
			// The server writes JSON-RPC to stdout only. Anything it logs goes
			// to stderr so it cannot corrupt the protocol stream.
			Stderr: os.Stderr,
		},
	})
	if err != nil {
		return nil, errors.Join(errors.New("start knolo MCP server"), err)
	}
	if err := tools.Init(ctx); err != nil {
		_ = tools.Close()
		return nil, errors.Join(errors.New("initialize knolo MCP server"), err)
	}
	return tools, nil
}
