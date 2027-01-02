defmodule Knolo.Examples.ElixirMcpClient do
  @moduledoc """
  Elixir stdio MCP client configuration for Hermes/Anubis MCP connecting OTP
  supervision trees to a pinned local Knolo Knowledge Image via @knolo/mcp@0.2.6.
  """

  @knolo_pkg "@knolo/mcp@0.2.6"

  @spec transport_spec(String.t()) :: {:ok, map()} | {:error, :relative_config_path}
  def transport_spec(knolo_config_path) when is_binary(knolo_config_path) do
    if Path.type(knolo_config_path) == :absolute do
      {:ok,
       %{
         transport: :stdio,
         command: "npx",
         args: ["-y", @knolo_pkg, "--config", knolo_config_path],
         client_info: %{name: "elixir-knolo-client", version: "0.1.0"}
       }}
    else
      {:error, :relative_config_path}
    end
  end

  @spec search_payload(String.t(), String.t(), pos_integer()) :: map()
  def search_payload(image_id, query, limit \\ 3)
      when is_binary(image_id) and is_binary(query) and is_integer(limit) and limit > 0 do
    %{
      name: "knolo_search",
      arguments: %{
        "imageId" => image_id,
        "query" => query,
        "limit" => limit
      }
    }
  end
end
