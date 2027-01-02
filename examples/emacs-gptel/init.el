;; Knolo stdio MCP server configuration for Emacs using mcp.el and gptel.
;; Knolo runs locally over stdio, does not open a port, does not call a model,
;; and does not read an API key. Replace /absolute/knolo-mcp.json with the
;; absolute path to a Knolo MCP config pointing at a pinned local Knowledge Image.

(use-package gptel
  :ensure t
  :config
  (setq gptel-use-tools t)
  (require 'gptel-integrations))

(use-package mcp
  :ensure t
  :after gptel
  :custom
  (mcp-hub-servers
   '(("knolo"
      . (:command "npx"
         :args ("-y" "@knolo/mcp@0.2.7" "--config" "/absolute/knolo-mcp.json")))))
  :config
  (require 'mcp-hub)
  :hook (after-init . mcp-hub-start-all-server))
