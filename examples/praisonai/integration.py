"""Draft local Knolo MCP bridge for PraisonAI; no network call until started."""
from pathlib import Path
import argparse

def connect(config, node, server, mcp_cls):
    config, server = Path(config).expanduser().resolve(), Path(server).expanduser().resolve()
    if not config.is_file():
        raise FileNotFoundError(f"Knolo config not found: {config}")
    if not server.is_file():
        raise FileNotFoundError(f"Knolo MCP server not found: {server}")
    return mcp_cls(command=node, args=[str(server), "--config", str(config)])

def main():
    parser = argparse.ArgumentParser(description="Connect PraisonAI to a locally configured Knolo MCP server")
    parser.add_argument("--config", required=True)
    parser.add_argument("--server", required=True, help="Path to the Knolo MCP server entrypoint")
    parser.add_argument("--node", default="node")
    parser.add_argument("--question", help="Optional question; requires a configured model and may incur model charges")
    args = parser.parse_args()
    from praisonaiagents import Agent, MCP
    tools = connect(args.config, args.node, args.server, MCP)
    try:
        if args.question:
            agent = Agent(name="KnoloReader", instructions="Use the Knolo tools to search the mounted knowledge, and distinguish retrieved evidence from inference.", tools=tools)
            print(agent.start(args.question))
        else:
            print("PraisonAI MCP initialization completed. No model request was made.")
    finally:
        tools.shutdown()

if __name__ == "__main__":
    main()
