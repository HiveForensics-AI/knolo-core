# frozen_string_literal: true

require "json"
require "tmpdir"
require_relative "knolo"

def check(condition, message)
  raise message unless condition
end

def expect_error(code)
  yield
  raise "Expected #{code}"
rescue Knolo::Error => e
  raise unless e.message.start_with?(code)
end

config = File.realpath(ENV.fetch("KNOLO_MCP_CONFIG"))
options = { config: config, image_id: "support-policy" }
options[:server] = ENV.fetch("KNOLO_MCP_SERVER") if ENV.key?("KNOLO_MCP_SERVER")
expected = "Annual enterprise refunds are available within 30 days."

# Only construct the local chat and inspect its tool registry. No model request.
context = RubyLLM.context { |c| c.ollama_api_base = "http://127.0.0.1:11434/v1" }
record = Knolo.open(**options) do |reader|
  check(reader.tools == %w[knolo_get knolo_search knolo_status knolo_verify], "Unexpected MCP tools")
  tool = Knolo::Lookup.new(reader)
  chat = context.chat(model: "fixture", provider: :ollama, assume_model_exists: true).with_tools(tool)
  check(chat.tools.keys == [tool.name.to_sym], "Expected a single lookup tool")
  check(tool.call(query: "apricot") == { "found" => false }, "Expected a miss")

  hit = tool.call(query: "enterprise refunds")
  check(hit.fetch("found") && hit.fetch("text") == expected, "Wrong passage")
  check(hit.fetch("receiptId").match?(/\Aqr_[0-9a-f]+\z/), "Expected query receipt")
  ref = hit.fetch("reference")
  check(ref.fetch("imageId") == "support-policy", "Wrong image")
  check(ref.fetch("stateRoot") == reader.verify, "Different root")
  check(ref.fetch("objectId").start_with?("sha256-"), "Missing object id")
  check(ref.fetch("end") - ref.fetch("start") == expected.bytesize, "Wrong byte range")
  JSON.generate(hit)
end

# Round-trip the locator, then use a fresh stdio process. No query replay.
saved = JSON.parse(record)
reference = saved.fetch("reference")
Knolo.open(**options) do |reader|
  check(reader.read(reference) == expected, "Could not reopen original passage")
  expect_error("STATE_ROOT_MISMATCH") do
    reader.read(reference.merge("stateRoot" => "sha256-#{'0' * 64}"))
  end
  expect_error("Wrong image") { reader.read(reference.merge("imageId" => "another-image")) }
  expect_error("Expected a pinned state root") { reader.read(reference.merge("stateRoot" => nil)) }
end

# Use a regular file in place of a directory. Works even under elevated permissions.
Dir.mktmpdir("knolo ruby ") do |dir|
  blocked = File.join(dir, "not a directory")
  File.write(blocked, "")
  broken = File.join(dir, "no audit.json")
  File.write(broken, JSON.generate(JSON.parse(File.read(config)).merge("auditDir" => blocked)))
  Knolo.open(**options.merge(config: broken)) do |reader|
    expect_error("AUDIT_UNAVAILABLE") { reader.lookup("enterprise refunds") }
  end
end

puts JSON.generate(verified: true, reopened: true, stale_root_rejected: true,
                   audit_failure_rejected: true, receipt_id: saved.fetch("receiptId"))
