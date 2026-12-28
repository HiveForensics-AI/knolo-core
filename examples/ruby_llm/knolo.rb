# frozen_string_literal: true

require "ruby_llm"

# The host chooses the server and image. The model supplies just a query.
module Knolo
  class Error < StandardError; end

  def self.open(config:, image_id:, server: File.expand_path("../../packages/mcp/bin/knolo-mcp.mjs", __dir__))
    mcp = RubyLLM.mcp(command: ["node", File.realpath(server), "--config", File.realpath(config)], timeout: 30)
    yield Reader.new(mcp, image_id)
  ensure
    mcp&.close
  end

  class Reader
    RANGE_KEYS = %w[imageId stateRoot objectId start end].freeze
    RECEIPT_KEYS = %w[imageId stateRoot receiptId planRoot resultRoot].freeze

    def initialize(mcp, image_id)
      @mcp = mcp
      @image_id = image_id
    end

    def tools
      @mcp.tools.map(&:name).sort
    end

    def verify
      mount = request(:knolo_status).fetch("mounts").find { |m| m.fetch("imageId") == @image_id }
      raise Error, "Mount is not ready" unless mount && mount.fetch("status") == "ready"

      result = request(:knolo_verify, imageId: @image_id).fetch("results").find do |item|
        item.fetch("imageId") == @image_id
      end
      unless result && result.fetch("valid") == true && result.fetch("stateRoot") == mount.fetch("stateRoot")
        raise Error, "Could not verify the mounted image"
      end

      result.fetch("stateRoot")
    end

    def lookup(query)
      root = verify
      response = request(:knolo_search, query: query, imageIds: [@image_id], limit: 1)
      hit = response.fetch("hits").first
      return { "found" => false } unless hit

      raise Error, "Mount changed during search" unless hit.fetch("stateRoot") == root

      # Keep the query receipt separate from the fields needed for knolo_get.
      receipt = response.fetch("receipts").find do |entry|
        RECEIPT_KEYS.all? { |key| entry.fetch(key) == hit.fetch(key) }
      end
      raise Error, "Missing matching query receipt" unless receipt

      reference = hit.slice(*RANGE_KEYS)
      { "found" => true, "text" => read(reference), "reference" => reference,
        "receiptId" => receipt.fetch("receiptId") }
    end

    # Re-read the same byte range in another session. Never retry without stateRoot.
    def read(reference)
      range = RANGE_KEYS.to_h { |key| [key, reference.fetch(key)] }
      raise Error, "Wrong image" unless range.fetch("imageId") == @image_id
      unless /\Asha256-[0-9a-f]{64}\z/.match?(range.fetch("stateRoot"))
        raise Error, "Expected a pinned state root"
      end

      page = request(:knolo_get, **range)
      raise Error, "Different range returned" unless page.slice(*RANGE_KEYS) == range

      page.fetch("content")
    end

    private

    def request(name, **arguments)
      result = @mcp.call(name, **arguments)
      raise Error, result.text if result.error?
      raise Error, "Missing structured MCP result" unless result.structured.is_a?(Hash)

      result.structured
    end
  end

  class Lookup < RubyLLM::Tool
    description "Look up a passage in the local knowledge image and return its reference."
    parameter :query, description: "Words to search for in this image"

    def initialize(reader)
      @reader = reader
    end

    def execute(query:)
      @reader.lookup(query)
    end
  end
end
